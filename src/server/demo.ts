import 'server-only';

/** True on a deployment marked as a demo (DEMO_MODE=on, see env.ts). Read straight from the environment: it is not secret. */
export const isDemo = () => process.env.DEMO_MODE === 'on';
