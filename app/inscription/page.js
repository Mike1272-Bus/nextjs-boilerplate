import { redirect } from 'next/navigation';

// L'ancien formulaire est remplacé par l'écran « Créer mon compte » de l'application :
// le client crée son compte seul et commence son essai gratuit tout de suite.
// Les anciens liens /inscription (site, WhatsApp) continuent de marcher.
export default function Inscription() {
  redirect('/?compte=nouveau');
}
