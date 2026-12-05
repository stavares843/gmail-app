import { Router } from 'express';
import passport from 'passport';
import { prisma } from '@pkg/db';

const router = Router();

// accessType offline + prompt consent make Google return a refresh token, so
// Gmail access keeps working after the first hour
router.get('/google', passport.authenticate('google', { accessType: 'offline', prompt: 'consent' } as any));

router.get('/google/callback', passport.authenticate('google', {
  failureRedirect: '/auth/google',
  successRedirect: (process.env.WEB_URL || 'http://localhost:3000') + '/dashboard'
}));

// Friendly failure page for OAuth errors
router.get('/failure', (req, res) => {
  res.status(500).send('Sign-in failed. If this persists, please try again in a minute or contact support.');
});

router.get('/me', (req, res) => {
  // Check if session exists
  if (!req.session || !req.session.id) {
    return res.status(401).json({ 
      error: 'No session',
      redirect: true
    });
  }

  // Check if user is authenticated
  if (!req.user) {
    return res.status(401).json({ 
      error: 'Not authenticated',
      redirect: true
    });
  }

  res.json({ user: req.user });
});

// List connected accounts for the current user
router.get('/accounts', async (req: any, res) => {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' });
  const accounts = await prisma.account.findMany({ where: { userId: req.user.id }, select: { id: true, emailAddress: true, provider: true } });
  res.json({ accounts });
});

router.get('/logout', (req, res, next) => {
  req.logout(function(err){
    if (err) return next(err);
    // Back to the web app; the API has no page at /
    res.redirect(process.env.WEB_URL || 'http://localhost:3000');
  });
});

export default router;
