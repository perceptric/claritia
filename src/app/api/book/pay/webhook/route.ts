// The address Stripe sent connected accounts' events to while Scheduling took paid meetings. The platform's endpoint
// moves to /api/pay/stripe/webhook the next time a team connects Stripe (src/lib/pay/stripe.ts); until then form
// payments' events still arrive here, so they're handled the same way.
export { POST } from "../../../pay/stripe/webhook/route";
