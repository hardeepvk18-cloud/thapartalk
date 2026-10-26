// Prints a new pair of keys for phone notifications. Run once, put both lines in server/.env
// (and in your hosting dashboard), and never change them: new keys drop every existing subscription.
import webpush from 'web-push';

const { publicKey, privateKey } = webpush.generateVAPIDKeys();
console.log('Add these to server/.env:\n');
console.log(`VAPID_PUBLIC_KEY=${publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${privateKey}`);
console.log('VAPID_SUBJECT=mailto:your-email@example.com');
