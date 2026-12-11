-- is_admin() does not need elevated rights: profiles is readable by every
-- signed-in user, so run it as the caller (clears advisor lint 0029).
alter function public.is_admin() security invoker;
