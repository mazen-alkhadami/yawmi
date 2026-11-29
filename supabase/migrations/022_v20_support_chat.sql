-- Yawmi v2.0: Manager <-> Super Admin Support Chat System

-- 1) جدول إعدادات الشات وساعات الرد (صف واحد قابل للتعديل من لوحة التحكم)
CREATE TABLE IF NOT EXISTS public.support_settings (
    id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    work_hours_per_day INT NOT NULL DEFAULT 7,
    response_time_label TEXT NOT NULL DEFAULT 'متوسط الرد خلال 7 ساعات باليوم',
    auto_reply_text TEXT DEFAULT 'مرحباً بك في دعم يومي، تم استلام رسالتك وسيتم الرد عليك في أقرب وقت.',
    is_active BOOLEAN NOT NULL DEFAULT true,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.support_settings (id, work_hours_per_day, response_time_label)
VALUES (1, 7, 'متوسط الرد خلال 7 ساعات باليوم')
ON CONFLICT (id) DO NOTHING;

-- 2) جدول المحادثات بين المدراء والإدارة
CREATE TABLE IF NOT EXISTS public.support_conversations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    manager_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    type TEXT NOT NULL CHECK (type IN ('request', 'inquiry')),
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3) جدول الرسائل داخل كل محادثة
CREATE TABLE IF NOT EXISTS public.support_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES public.support_conversations(id) ON DELETE CASCADE,
    sender_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    sender_role TEXT NOT NULL CHECK (sender_role IN ('admin', 'manager')),
    content TEXT NOT NULL,
    is_read BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_support_conv_manager ON public.support_conversations(manager_id);
CREATE INDEX IF NOT EXISTS idx_support_conv_updated ON public.support_conversations(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_msg_conv ON public.support_messages(conversation_id, created_at ASC);

ALTER TABLE public.support_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_messages ENABLE ROW LEVEL SECURITY;

GRANT ALL ON TABLE public.support_settings TO service_role;
GRANT ALL ON TABLE public.support_conversations TO service_role;
GRANT ALL ON TABLE public.support_messages TO service_role;
GRANT SELECT ON TABLE public.support_settings TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.support_conversations TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.support_messages TO authenticated;
