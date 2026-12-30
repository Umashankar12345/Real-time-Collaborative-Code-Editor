const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const axios = require('axios');
const rateLimit = require('express-rate-limit');
const User = require('../models/User');
const requireAuth = require('../middleware/requireAuth');
const sendEmail = require('../utils/sendEmail');
const { encryptSecret } = require('../utils/crypto');
const { getJwtSecret } = require('../config/jwt');

const router = express.Router();
const JWT_SECRET = getJwtSecret();

const getAllowedClientUrl = (req) => {
  const defaultUrl = process.env.CLIENT_URL || 'http://localhost:5173';
  const allowedOrigins = new Set([
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:5174',
    'http://127.0.0.1:5174',
  ]);
  if (process.env.CLIENT_URL) {
    allowedOrigins.add(process.env.CLIENT_URL);
  }

  const candidate = req?.headers?.origin || req?.headers?.referer;
  if (candidate) {
    try {
      const origin = new URL(candidate).origin;
      if (allowedOrigins.has(origin)) {
        return origin;
      }
    } catch {
      // Ignore malformed Origin/Referer headers
    }
  }
  return defaultUrl;
};

const createAuthLimiter = (maxRequests, message) =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: maxRequests,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message },
  });

const registerLimiter = createAuthLimiter(20, 'Too many registration attempts, please try again later.');
const loginLimiter = createAuthLimiter(20, 'Too many login attempts, please try again later.');
const forgotPasswordLimiter = createAuthLimiter(10, 'Too many password reset requests, please try again later.');
const resetPasswordLimiter = createAuthLimiter(10, 'Too many password reset attempts, please try again later.');

const generateTokenAndSetCookie = (res, userId) => {
  const token = jwt.sign({ id: userId }, JWT_SECRET, { expiresIn: '7d' });
  const isProd = process.env.NODE_ENV === 'production';
  res.cookie('token', token, {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000 // 7 days
  });
  return token;
};

router.post('/register', registerLimiter, async (req, res) => {
  try {
    const { fullName, email, username, password } = req.body;
    
    if (!fullName || !email || !username || !password) {
      return res.status(400).json({ message: 'All fields are required' });
    }

    // Check if user exists by email or username
    const existingUser = await User.findOne({ $or: [{ email }, { username }] });
    if (existingUser) {
      if (existingUser.email === email) {
        return res.status(400).json({ message: 'Email address is already registered' });
      }
      return res.status(400).json({ message: 'Username is already taken' });
    }

    if (password.length < 6) {
      return res.status(400).json({ message: 'Password is too weak' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const newUser = new User({
      fullName,
      email,
      username,
      passwordHash: hashedPassword,
    });
    
    await newUser.save();
    const token = generateTokenAndSetCookie(res, newUser._id);

    const userResponse = { id: newUser._id, fullName: newUser.fullName, username: newUser.username, email: newUser.email, avatar: newUser.avatar };
    res.status(201).json({ token, user: userResponse });
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ message: 'Server error during registration' });
  }
});

router.post('/login', loginLimiter, async (req, res) => {
  try {
    const { username, email, password } = req.body;
    const loginIdentifier = username || email;
    
    const user = await User.findOne({ $or: [{ username: loginIdentifier }, { email: loginIdentifier }] });
    if (!user || !user.passwordHash) {
      return res.status(401).json({ message: 'Invalid username/email or password' });
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      return res.status(401).json({ message: 'Invalid username/email or password' });
    }

    user.lastLogin = new Date();
    await user.save();

    const token = generateTokenAndSetCookie(res, user._id);

    const userResponse = { id: user._id, fullName: user.fullName, username: user.username, email: user.email, avatar: user.avatar };
    res.json({ token, user: userResponse });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ message: 'Server error during login' });
  }
});

router.post('/logout', (req, res) => {
  res.clearCookie('token');
  res.json({ message: 'Logged out successfully' });
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user, token: req.token });
});

// Forgot Password Flow
router.post('/forgot-password', forgotPasswordLimiter, async (req, res) => {
  try {
    const { email } = req.body;
    const user = await User.findOne({ email });
    if (!user) {
      // Avoid revealing whether the user exists for security
      return res.json({ message: 'If that email exists, a password reset link has been sent.' });
    }

    const resetToken = crypto.randomBytes(32).toString('hex');
    user.resetPasswordToken = await bcrypt.hash(resetToken, 10);
    user.resetPasswordExpires = Date.now() + 3600000; // 1 hour
    await user.save();

    const clientUrl = getAllowedClientUrl(req);
    const resetUrl = `${clientUrl}/reset-password?token=${resetToken}&email=${encodeURIComponent(user.email)}`;

    await sendEmail({
      to: user.email,
      subject: 'CodeCollab - Password Reset Request',
      text: `Hello,\n\nYou requested a password reset for your CodeCollab account.\nPlease click the link below to reset your password (valid for 1 hour):\n\n${resetUrl}\n\nIf you did not request this, please ignore this email.`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 500px; margin: auto; padding: 20px; background: #18181B; color: #E4E4E7; border-radius: 12px; border: 1px solid #27272A;">
          <h2 style="color: #00F5FF; margin-top: 0;">Password Reset Request</h2>
          <p>You recently requested to reset your password for your CodeCollab account.</p>
          <div style="margin: 30px 0;">
            <a href="${resetUrl}" style="background: linear-gradient(to right, #00A8FF, #8B5CF6); color: white; padding: 12px 24px; text-decoration: none; border-radius: 8px; font-weight: bold; display: inline-block;">Reset Password</a>
          </div>
          <p style="font-size: 12px; color: #A1A1AA;">This link expires in 1 hour. If you didn't request this reset, you can safely ignore this email.</p>
        </div>
      `
    });
    
    res.json({ message: 'If that email exists, a password reset link has been sent.' });
  } catch (error) {
    console.error('Forgot password error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Reset Password
router.post('/reset-password', resetPasswordLimiter, async (req, res) => {
  try {
    const { email, token, newPassword } = req.body;
    if (!email || !token || !newPassword) {
      return res.status(400).json({ message: 'Email, token, and new password are required' });
    }
    if (newPassword.length < 6) {
      return res.status(400).json({ message: 'Password must be at least 6 characters long' });
    }

    const user = await User.findOne({ 
      email, 
      resetPasswordExpires: { $gt: Date.now() } 
    });

    if (!user || !user.resetPasswordToken || !(await bcrypt.compare(token, user.resetPasswordToken))) {
      return res.status(400).json({ message: 'Invalid or expired token' });
    }

    user.passwordHash = await bcrypt.hash(newPassword, 10);
    user.resetPasswordToken = undefined;
    user.resetPasswordExpires = undefined;
    await user.save();

    res.json({ message: 'Password has been reset successfully' });
  } catch (error) {
    console.error('Reset password error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// GitHub OAuth Flow
router.get('/github/login', (req, res) => {
  const clientId = process.env.GITHUB_CLIENT_ID;
  const clientUrl = getAllowedClientUrl(req);
  if (!clientId) {
    return res.redirect(`${clientUrl}/login?error=GitHubOAuthNotConfigured`);
  }
  const serverUrl = (process.env.SERVER_URL || 'http://localhost:5000').replace(/\/+$/, '');
  const redirectUri = `${serverUrl}/api/auth/github/callback`;
  res.redirect(`https://github.com/login/oauth/authorize?client_id=${clientId}&redirect_uri=${redirectUri}&scope=user:email,repo`);
});

router.get('/github/callback', async (req, res) => {
  const clientUrl = process.env.CLIENT_URL || 'http://localhost:5173';
  try {
    const { code } = req.query;
    if (!code) return res.redirect(`${clientUrl}/?error=NoCodeProvided`);

    // Exchange code for token
    const tokenResponse = await axios.post('https://github.com/login/oauth/access_token', {
      client_id: process.env.GITHUB_CLIENT_ID,
      client_secret: process.env.GITHUB_CLIENT_SECRET,
      code,
    }, { headers: { Accept: 'application/json' } });

    const accessToken = tokenResponse.data.access_token;
    if (!accessToken) throw new Error('No access token received');

    // Get user info
    const userResponse = await axios.get('https://api.github.com/user', {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    
    // Get emails (GitHub primary email might be hidden)
    const emailResponse = await axios.get('https://api.github.com/user/emails', {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    
    const primaryEmailObj = emailResponse.data.find(e => e.primary) || emailResponse.data[0];
    const primaryEmail = primaryEmailObj.email;
    const githubData = userResponse.data;

    let user = await User.findOne({ $or: [{ githubId: githubData.id.toString() }, { email: primaryEmail }] });
    
    const encryptedToken = encryptSecret(accessToken);

    if (user) {
      let changed = false;
      if (!user.githubId) {
        user.githubId = githubData.id.toString();
        changed = true;
      }
      if (user.githubUsername !== githubData.login) {
        user.githubUsername = githubData.login;
        changed = true;
      }
      user.githubAccessTokenEncrypted = encryptedToken;
      changed = true;
      if (changed) await user.save();
    } else {
      user = new User({
        fullName: githubData.name || githubData.login,
        email: primaryEmail,
        username: githubData.login + '_' + Math.floor(Math.random() * 10000), // Ensure unique
        githubId: githubData.id.toString(),
        githubUsername: githubData.login,
        githubAccessTokenEncrypted: encryptedToken,
        avatar: githubData.avatar_url,
        isEmailVerified: true // OAuth providers verify emails
      });
      await user.save();
    }

    generateTokenAndSetCookie(res, user._id);
    res.redirect(`${clientUrl}/`); // Redirect to dashboard
  } catch (error) {
    console.error('GitHub OAuth error:', error.response?.data || error.message);
    res.redirect(`${clientUrl}/?error=OAuthFailed`);
  }
});

// Google OAuth Flow
router.get('/google/login', (req, res) => {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientUrl = getAllowedClientUrl(req);
  if (!clientId || clientId.includes('placeholder')) {
    return res.redirect(`${clientUrl}/login?error=GoogleOAuthNotConfigured`);
  }
  const serverUrl = (process.env.SERVER_URL || 'http://localhost:5000').replace(/\/+$/, '');
  const redirectUri = `${serverUrl}/api/auth/google/callback`;
  const scope = 'https://www.googleapis.com/auth/userinfo.profile https://www.googleapis.com/auth/userinfo.email';
  res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?client_id=${clientId}&redirect_uri=${redirectUri}&response_type=code&scope=${scope}`);
});

router.get('/google/callback', async (req, res) => {
  const clientUrl = process.env.CLIENT_URL || 'http://localhost:5173';
  try {
    const { code } = req.query;
    if (!code) return res.redirect(`${clientUrl}/?error=NoCodeProvided`);

    // Exchange code for token
    const tokenResponse = await axios.post('https://oauth2.googleapis.com/token', {
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      code,
      grant_type: 'authorization_code',
      redirect_uri: `${(process.env.SERVER_URL || 'http://localhost:5000').replace(/\/+$/, '')}/api/auth/google/callback`
    });

    const accessToken = tokenResponse.data.access_token;
    if (!accessToken) throw new Error('No access token received');

    // Get user info
    const userResponse = await axios.get('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    
    const googleData = userResponse.data;

    let user = await User.findOne({ $or: [{ googleId: googleData.id }, { email: googleData.email }] });
    
    if (user) {
      if (!user.googleId) {
        user.googleId = googleData.id;
        await user.save();
      }
    } else {
      user = new User({
        fullName: googleData.name,
        email: googleData.email,
        username: googleData.email.split('@')[0] + '_' + Math.floor(Math.random() * 10000), // Ensure unique
        googleId: googleData.id,
        avatar: googleData.picture,
        isEmailVerified: true
      });
      await user.save();
    }

    generateTokenAndSetCookie(res, user._id);
    res.redirect(`${clientUrl}/`); // Redirect to dashboard
  } catch (error) {
    console.error('Google OAuth error:', error.response?.data || error.message);
    res.redirect(`${clientUrl}/?error=OAuthFailed`);
  }
});

module.exports = router;
