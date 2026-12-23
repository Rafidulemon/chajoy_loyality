import 'server-only';

/** True on a deployment marked as a demo (DEMO_MODE=on, see env.ts). Read straight from the environment: it is not secret. */
export const isDemo = () => process.env.DEMO_MODE === 'on';

/** What the "Continue with Google" button should do (see useGoogleButton). Only whether the keys are set, never the keys. */
export const googleButton = (): 'on' | 'setup' | 'off' =>
  process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET ? 'on' : process.env.NODE_ENV === 'production' ? 'off' : 'setup';
