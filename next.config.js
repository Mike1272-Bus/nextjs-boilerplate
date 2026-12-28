module.exports = {
  reactStrictMode: true,
  // Ancien formulaire /inscription : remplacé par l'écran « Créer mon compte » de l'application
  async redirects() { return [{ source: '/inscription', destination: '/?compte=nouveau', permanent: false }]; }
};
