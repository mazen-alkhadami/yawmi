import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendPushNotification } from "@/lib/push/sendPush";

export const dynamic = "force-dynamic";

const MANAGER_ROLES = new Set(["company_manager", "company_admin"]);
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NO_CACHE = {
  "Cache-Control": "no-store, no-cache, must-revalidate",
  Pragma: "no-cache",
};

export async function GET(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "غير مصرح لك بالوصول." }, { status: 401 });
    }

    const { data: caller } = await supabase
      .from("profiles")
      .select("role, company_id")
      .eq("id", user.id)
      .maybeSingle();

    if (!caller) {
      return NextResponse.json({ error: "Profile not found" }, { status: 403 });
    }

    const admin = createAdminClient();
    if (!admin) {
      return NextResponse.json({ error: "Server configuration error" }, { status: 503 });
    }

    const url = new URL(request.url);
    const conversationId = url.searchParams.get("conversationId")?.trim() || "";

    const isSuperAdmin = caller.role === "super_admin";
    const isManager = MANAGER_ROLES.has(caller.role) && Boolean(caller.company_id);

    if (!isSuperAdmin && !isManager) {
      return NextResponse.json({ error: "غير مصرح لك بالوصول." }, { status: 403 });
    }

    // If requesting messages for a specific conversation
    if (conversationId) {
      if (!UUID_REGEX.test(conversationId)) {
        return NextResponse.json({ error: "معرّف المحادثة غير صالح." }, { status: 400 });
      }

      const { data: conv } = await admin
        .from("support_conversations")
        .select("*")
        .eq("id", conversationId)
        .maybeSingle();

      if (!conv) {
        return NextResponse.json({ error: "المحادثة غير موجودة." }, { status: 404 });
      }
      if (!isSuperAdmin && conv.company_id !== caller.company_id) {
        return NextResponse.json({ error: "غير مصرح لك بالوصول." }, { status: 403 });
      }

      const { data: messages, error: msgErr } = await admin
        .from("support_messages")
        .select("*")
        .eq("conversation_id", conversationId)
        .order("created_at", { ascending: true });

      if (msgErr) {
        return NextResponse.json({ error: msgErr.message }, { status: 500 });
      }

      // Mark opposite-side messages as read
      const targetSenderRole = isSuperAdmin ? "manager" : "admin";
      await admin
        .from("support_messages")
        .update({ is_read: true })
        .eq("conversation_id", conversationId)
        .eq("sender_role", targetSenderRole)
        .eq("is_read", false);

      return NextResponse.json(
        { ok: true, conversation: conv, messages: messages || [] },
        { headers: NO_CACHE }
      );
    }

    // List conversations
    let convQuery = admin
      .from("support_conversations")
      .select("*")
      .order("updated_at", { ascending: false });

    if (!isSuperAdmin) {
      convQuery = convQuery.eq("company_id", caller.company_id);
    }

    const { data: rawConvs, error: convErr } = await convQuery;
    if (convErr) {
      return NextResponse.json({ error: convErr.message }, { status: 500 });
    }

    const convs = rawConvs || [];
    const convIds = convs.map((c: any) => c.id);
    const companyIds = Array.from(new Set(convs.map((c: any) => c.company_id).filter(Boolean)));
    const managerIds = Array.from(new Set(convs.map((c: any) => c.manager_id).filter(Boolean)));

    const [compsRes, profsRes, msgsRes, settingsRes] = await Promise.all([
      companyIds.length > 0
        ? admin.from("companies").select("id, name, status").in("id", companyIds)
        : Promise.resolve({ data: [] }),
      managerIds.length > 0
        ? admin.from("profiles").select("id, full_name, email").in("id", managerIds)
        : Promise.resolve({ data: [] }),
      convIds.length > 0
        ? admin
            .from("support_messages")
            .select("id, conversation_id, sender_role, content, is_read, created_at")
            .in("conversation_id", convIds)
            .order("created_at", { ascending: false })
        : Promise.resolve({ data: [] }),
      admin.from("support_settings").select("*").eq("id", 1).maybeSingle(),
    ]);

    const companyMap = new Map((compsRes.data || []).map((c: any) => [c.id, c]));
    const managerMap = new Map((profsRes.data || []).map((p: any) => [p.id, p]));
    const targetUnreadRole = isSuperAdmin ? "manager" : "admin";

    const unreadByConv = new Map<string, number>();
    const lastMsgByConv = new Map<string, any>();

    for (const m of msgsRes.data || []) {
      if (!lastMsgByConv.has(m.conversation_id)) {
        lastMsgByConv.set(m.conversation_id, m);
      }
      if (m.sender_role === targetUnreadRole && !m.is_read) {
        unreadByConv.set(m.conversation_id, (unreadByConv.get(m.conversation_id) || 0) + 1);
      }
    }

    const enriched = convs.map((c: any) => ({
      ...c,
      company: companyMap.get(c.company_id) || null,
      manager: managerMap.get(c.manager_id) || null,
      unread_count: unreadByConv.get(c.id) || 0,
      last_message: lastMsgByConv.get(c.id) || null,
    }));

    return NextResponse.json(
      {
        ok: true,
        conversations: enriched,
        settings: settingsRes.data || null,
      },
      { headers: NO_CACHE }
    );
  } catch (err: any) {
    console.error("Support chat GET error:", err);
    return NextResponse.json({ error: err?.message || "Server error" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "غير مصرح لك بالوصول." }, { status: 401 });
    }

    const { data: caller } = await supabase
      .from("profiles")
      .select("role, company_id, full_name")
      .eq("id", user.id)
      .maybeSingle();

    if (!caller) {
      return NextResponse.json({ error: "Profile not found" }, { status: 403 });
    }

    const isSuperAdmin = caller.role === "super_admin";
    const isManager = MANAGER_ROLES.has(caller.role) && Boolean(caller.company_id);

    if (!isSuperAdmin && !isManager) {
      return NextResponse.json({ error: "غير مصرح لك بالوصول." }, { status: 403 });
    }

    const admin = createAdminClient();
    if (!admin) {
      return NextResponse.json({ error: "Server configuration error" }, { status: 503 });
    }

    const body = await request.json().catch(() => ({}));
    const conversationId =
      typeof body?.conversationId === "string" ? body.conversationId.trim() : "";
    const content = typeof body?.content === "string" ? body.content.trim() : "";

    if (!content) {
      return NextResponse.json({ error: "يرجى كتابة نص الرسالة." }, { status: 400 });
    }

    // Case A: Reply inside existing conversation
    if (conversationId) {
      if (!UUID_REGEX.test(conversationId)) {
        return NextResponse.json({ error: "معرّف المحادثة غير صالح." }, { status: 400 });
      }

      const { data: conv } = await admin
        .from("support_conversations")
        .select("*")
        .eq("id", conversationId)
        .maybeSingle();

      if (!conv) {
        return NextResponse.json({ error: "المحادثة غير موجودة." }, { status: 404 });
      }
      if (!isSuperAdmin && conv.company_id !== caller.company_id) {
        return NextResponse.json({ error: "غير مصرح لك بالوصول." }, { status: 403 });
      }

      const senderRole = isSuperAdmin ? "admin" : "manager";

      const { data: msg, error: msgErr } = await admin
        .from("support_messages")
        .insert({
          conversation_id: conversationId,
          sender_id: user.id,
          sender_role: senderRole,
          content,
          is_read: false,
        })
        .select("*")
        .single();

      if (msgErr || !msg) {
        return NextResponse.json({ error: msgErr?.message || "تعذر إرسال الرسالة." }, { status: 500 });
      }

      await admin
        .from("support_conversations")
        .update({ status: "open", updated_at: new Date().toISOString() })
        .eq("id", conversationId);

      // Non-blocking Web Push
      try {
        if (isSuperAdmin) {
          await sendPushNotification(
            { userIds: [conv.manager_id] },
            {
              title: "رد جديد من دعم يَومي",
              body: content.slice(0, 120),
              url: "/dashboard",
              category: "support_chat_reply",
            }
          );
        } else {
          const [{ data: compRow }, { data: superAdmins }] = await Promise.all([
            admin.from("companies").select("name").eq("id", conv.company_id).maybeSingle(),
            admin.from("profiles").select("id").eq("role", "super_admin"),
          ]);
          const superAdminIds = (superAdmins || []).map((s: any) => s.id).filter(Boolean);
          if (superAdminIds.length > 0) {
            await sendPushNotification(
              { userIds: superAdminIds },
              {
                title: `رسالة دعم من ${compRow?.name || "منشأة"}`,
                body: content.slice(0, 120),
                url: "/hq?tab=support_chat",
                category: "support_chat_message",
              }
            );
          }
        }
      } catch {
        // Non-blocking
      }

      return NextResponse.json({ ok: true, message: msg });
    }

    // Case B: Manager starts a new conversation ('request' | 'inquiry')
    if (!isManager || !caller.company_id) {
      return NextResponse.json({ error: "المدراء فقط يمكنهم بدء محادثة جديدة." }, { status: 403 });
    }

    const type = body?.type === "request" || body?.type === "inquiry" ? body.type : "inquiry";

    const { data: newConv, error: convErr } = await admin
      .from("support_conversations")
      .insert({
        company_id: caller.company_id,
        manager_id: user.id,
        type,
        status: "open",
      })
      .select("*")
      .single();

    if (convErr || !newConv) {
      return NextResponse.json(
        { error: convErr?.message || "تعذر إنشاء المحادثة." },
        { status: 500 }
      );
    }

    const { data: firstMsg, error: firstErr } = await admin
      .from("support_messages")
      .insert({
        conversation_id: newConv.id,
        sender_id: user.id,
        sender_role: "manager",
        content,
        is_read: false,
      })
      .select("*")
      .single();

    if (firstErr) {
      return NextResponse.json({ error: firstErr.message }, { status: 500 });
    }

    // Optional auto-reply from support_settings
    const { data: supportCfg } = await admin
      .from("support_settings")
      .select("is_active, auto_reply_text")
      .eq("id", 1)
      .maybeSingle();

    if (supportCfg?.is_active && supportCfg?.auto_reply_text?.trim()) {
      await admin.from("support_messages").insert({
        conversation_id: newConv.id,
        sender_id: user.id,
        sender_role: "admin",
        content: supportCfg.auto_reply_text.trim(),
        is_read: false,
      });
    }

    // Notify Super Admins
    try {
      const [{ data: compRow }, { data: superAdmins }] = await Promise.all([
        admin.from("companies").select("name").eq("id", caller.company_id).maybeSingle(),
        admin.from("profiles").select("id").eq("role", "super_admin"),
      ]);
      const superAdminIds = (superAdmins || []).map((s: any) => s.id).filter(Boolean);
      if (superAdminIds.length > 0) {
        await sendPushNotification(
          { userIds: superAdminIds },
          {
            title: `${type === "request" ? "طلب محادثة جديد" : "استفسار جديد"} — ${compRow?.name || "منشأة"}`,
            body: content.slice(0, 120),
            url: "/hq?tab=support_chat",
            category: "support_chat_new",
          }
        );
      }
    } catch {
      // Non-blocking
    }

    return NextResponse.json({ ok: true, conversation: newConv, message: firstMsg });
  } catch (err: any) {
    console.error("Support chat POST error:", err);
    return NextResponse.json({ error: err?.message || "Server error" }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "غير مصرح لك بالوصول." }, { status: 401 });
    }

    const { data: caller } = await supabase
      .from("profiles")
      .select("role, company_id")
      .eq("id", user.id)
      .maybeSingle();

    if (!caller) {
      return NextResponse.json({ error: "Profile not found" }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const conversationId =
      typeof body?.conversationId === "string" ? body.conversationId.trim() : "";
    const status = body?.status === "open" || body?.status === "closed" ? body.status : null;

    if (!UUID_REGEX.test(conversationId) || !status) {
      return NextResponse.json({ error: "بيانات غير صالحة." }, { status: 400 });
    }

    const admin = createAdminClient();
    if (!admin) {
      return NextResponse.json({ error: "Server configuration error" }, { status: 503 });
    }

    const { data: conv } = await admin
      .from("support_conversations")
      .select("id, company_id")
      .eq("id", conversationId)
      .maybeSingle();

    if (!conv) {
      return NextResponse.json({ error: "المحادثة غير موجودة." }, { status: 404 });
    }
    if (caller.role !== "super_admin" && conv.company_id !== caller.company_id) {
      return NextResponse.json({ error: "غير مصرح لك." }, { status: 403 });
    }

    const { data: updated, error } = await admin
      .from("support_conversations")
      .update({ status, updated_at: new Date().toISOString() })
      .eq("id", conversationId)
      .select("*")
      .single();

    if (error || !updated) {
      return NextResponse.json({ error: error?.message || "تعذر تحديث المحادثة." }, { status: 500 });
    }

    return NextResponse.json({ ok: true, conversation: updated });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Server error" }, { status: 500 });
  }
}
