/**
 * ChaJoy's own help, privacy and terms pages. Set the URLs in the environment once ChaJoy has them; until then the app
 * names them without a link rather than showing links that go nowhere.
 */
export const externalLinks = {
  help: process.env.NEXT_PUBLIC_HELP_URL || null,
  privacy: process.env.NEXT_PUBLIC_PRIVACY_URL || null,
  terms: process.env.NEXT_PUBLIC_TERMS_URL || null,
};
