const express = require('express');
const router = express.Router();
const { submitContact } = require('../controllers/contactController');
const { protectAdmin, permit, confirmMutation } = require('../middleware/adminAuth');

// Public route - Submit contact form
router.post('/', require('express-rate-limit')({windowMs:3600000,limit:5}), submitContact);

// Admin routes - Manage contacts
router.get('/', protectAdmin, permit('contacts:read'), require('../controllers/adminController').contacts);
router.patch('/:id', protectAdmin, permit('contacts:write'), confirmMutation, require('../controllers/adminController').changeContact);

module.exports = router;
