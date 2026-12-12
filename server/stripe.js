// Adjudic — Stripe Billing via API REST (sans SDK) : Veille (49€), Croissance PME (99€), Cabinet (199€).
const crypto = require("node:crypto");

const PLANS = ["veille", "croissance", "cabinet"];
const priceId = (plan, interval = "month") => {
  if (!PLANS.includes(plan)) return null;
  if (interval === "year") {
    return process.env[`STRIPE_PRICE_${plan.toUpperCase()}_YEAR`] || process.env[`STRIPE_PRICE_${plan.toUpperCase()}`] || null;
  }
  return process.env[`STRIPE_PRICE_${plan.toUpperCase()}`] || null;
};
const enabled = () => !!process.env.STRIPE_SECRET_KEY;

async function stripe(pathname, params) {
  const res = await fetch("https://api.stripe.com/v1/" + pathname, {
    method: "POST",
    headers: { Authorization: "Bearer " + process.env.STRIPE_SECRET_KEY, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params),
    signal: AbortSignal.timeout(15000),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error?.message || "Erreur Stripe");
  return json;
}

function checkoutSession(user, plan, baseUrl, interval = "month") {
  const price = priceId(plan, interval);
  if (!price) throw new Error("Formule inconnue ou prix Stripe non configuré");
  const p = {
    mode: "subscription",
    "line_items[0][price]": price,
    "line_items[0][quantity]": "1",
    client_reference_id: String(user.id),
    "metadata[plan]": plan,
    "metadata[interval]": interval === "year" ? "year" : "month",
    "subscription_data[metadata][plan]": plan,
    "subscription_data[metadata][user_id]": String(user.id),
    allow_promotion_codes: "true",
    success_url: baseUrl + "/account.html?checkout=success",
    cancel_url: baseUrl + "/account.html?checkout=cancel",
  };
  if (user.stripe_customer_id) p.customer = user.stripe_customer_id; else p.customer_email = user.email;
  return stripe("checkout/sessions", p);
}

const portalSession = (user, baseUrl) =>
  stripe("billing_portal/sessions", { customer: user.stripe_customer_id, return_url: baseUrl + "/account.html" });

function verifyWebhook(rawBody, header, secret = process.env.STRIPE_WEBHOOK_SECRET, tolerance = 300) {
  if (!secret || !header) return false;
  const parts = Object.fromEntries(header.split(",").map(kv => kv.split("=")).filter(([k]) => k === "t").map(([k, v]) => [k, v]));
  const sigs = header.split(",").filter(kv => kv.startsWith("v1=")).map(kv => kv.slice(3));
  if (!parts.t || !sigs.length || Math.abs(Date.now() / 1000 - +parts.t) > tolerance) return false;
  const expected = crypto.createHmac("sha256", secret).update(`${parts.t}.${rawBody}`).digest("hex");
  return sigs.some(s => s.length === expected.length && crypto.timingSafeEqual(Buffer.from(s), Buffer.from(expected)));
}

function applyEvent(db, event) {
  const o = event?.data?.object;
  if (!o) return;
  if (event.type === "checkout.session.completed" && o.client_reference_id) {
    db.prepare("UPDATE users SET stripe_customer_id = ?, plan = ?, sub_status = 'active' WHERE id = ?")
      .run(o.customer, o.metadata?.plan || "croissance", +o.client_reference_id);
  } else if (event.type.startsWith("customer.subscription.")) {
    const status = event.type === "customer.subscription.deleted" ? "canceled" : o.status;
    db.prepare("UPDATE users SET sub_status = ?, plan = COALESCE(?, plan) WHERE stripe_customer_id = ?")
      .run(status, o.metadata?.plan || null, o.customer);
  }
}

module.exports = { enabled, PLANS, checkoutSession, portalSession, verifyWebhook, applyEvent };
