-- ══════════════════════════════════════════════════════════════════
-- Plano `completo`: o pacote único que o kora.codes vende (R$ 89,90 por mês,
-- decisão do dono em 2026-11-30). Tudo o que o plano Avançado libera, menos o
-- Jarvas, que gera custo de IA por estabelecimento e fica à parte.
--
-- É com este plano que o cadastro sozinho (/comecar, função
-- cadastro-self-service) cria o estabelecimento; o código vive em
-- supabase/functions/_shared/pacoteKora.js. Estabelecimentos que já existem
-- não mudam de plano.
--
-- Idempotente. RODAR MANUALMENTE no SQL Editor do Supabase. As tabelas
-- planos e planos_modulos já têm RLS.
-- ══════════════════════════════════════════════════════════════════

INSERT INTO public.planos (codigo, nome, ordem)
SELECT 'completo', 'Completo', COALESCE(MAX(ordem), 0) + 1 FROM public.planos
ON CONFLICT (codigo) DO NOTHING;

INSERT INTO public.planos_modulos (plano_codigo, modulo_codigo)
SELECT 'completo', pm.modulo_codigo
  FROM public.planos_modulos pm
 WHERE pm.plano_codigo = 'avancado' AND pm.modulo_codigo <> 'jarvas'
ON CONFLICT DO NOTHING;
