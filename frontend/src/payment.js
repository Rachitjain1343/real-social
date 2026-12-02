// Accelerator program payment (UPI QR, confirmed by hand in the admin panel).
//
// To go live with your real QR:
//   1. Save your UPI QR image as  frontend/public/payment-qr.png
//   2. Set qrImage to '/payment-qr.png', and fill in amount and upiId below.
// While qrImage is empty, the page shows a "QR coming soon" placeholder.
export const PAYMENT = {
  qrImage: '/payment-qr.png',
  amount: '₹99',        // digital copy, per month (see legal/program-terms.md)
  printAmount: '₹159',  // printed copy, per month; Porter delivery fee paid on arrival, Indore only
  upiId: '',            // e.g. 'realsocial@okaxis' (shown under the QR, so people can also pay by UPI ID)
  payeeName: 'Real Social',
};
