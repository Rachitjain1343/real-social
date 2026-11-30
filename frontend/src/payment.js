// Accelerator program payment (UPI QR, confirmed by hand in the admin panel).
//
// To go live with your real QR:
//   1. Save your UPI QR image as  frontend/public/payment-qr.png
//   2. Set qrImage to '/payment-qr.png', and fill in amount and upiId below.
// While qrImage is empty, the page shows a "QR coming soon" placeholder.
export const PAYMENT = {
  qrImage: '',          // e.g. '/payment-qr.png'
  amount: '₹99',        // one-time fee, see legal/program-terms.md
  upiId: '',            // e.g. 'realsocial@okaxis' (shown under the QR, so people can also pay by UPI ID)
  payeeName: 'Real Social',
};
