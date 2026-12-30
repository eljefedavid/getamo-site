// Where the live site signs people up and makes their codes. Nothing here is secret: the key is Supabase's publishable one.
// `open` stays false until Amo is switched on in OMNIA (OMNIA_AMO=1). Set it to true to let the public sign up.
export const CONFIG = {
  open: false,
  engine: 'https://omnia-flux-engine-production.up.railway.app',
  auth: 'https://vjttpdvpskqndazlinor.supabase.co/auth/v1',
  key: 'sb_publishable_VbWp6j-t8vJ8e8r2fGl5eg_2Db-dHTb',
};
