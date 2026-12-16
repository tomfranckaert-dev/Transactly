export const welcomeEmail = (agentName: string) => `
<div style="font-family: Inter Tight, sans-serif; max-width: 560px; margin: 0 auto; padding: 40px 20px;">
  <img src="https://transactly.nl/logo.png" width="48" style="margin-bottom: 24px"/>
  <h1 style="font-size: 24px; color: #111418;">
    Welkom bij Transactly, ${agentName}!
  </h1>
  <p style="color: #5b6670; line-height: 1.7;">
    Je account is aangemaakt. Je kunt nu je eerste deal aanmaken en beginnen met automatiseren.
  </p>
  <a href="https://transactly.nl/dashboard/new-deal"
  style="display: inline-block; background: #0e5e6f; color: white; padding: 12px 24px; border-radius: 8px;
  text-decoration: none; font-weight: 600; margin-top: 16px;">
    Eerste deal aanmaken →
  </a>
</div>`;

export const newDealEmail = (agentName: string, address: string) => `
<div style="font-family: Inter Tight, sans-serif; max-width: 560px; margin: 0 auto; padding: 40px 20px;">
  <h2 style="color: #111418;">Nieuwe deal aangemaakt</h2>
  <p style="color: #5b6670;">
    ${agentName}, je deal voor <strong>${address}</strong> is aangemaakt in Transactly.
  </p>
</div>`;

export const dealClosedEmail = (agentName: string, address: string, price: number) => `
<div style="font-family: Inter Tight, sans-serif; max-width: 560px; margin: 0 auto; padding: 40px 20px;">
  <h2 style="color: #1e7a46;">Deal gesloten!</h2>
  <p style="color: #5b6670;">
    Gefeliciteerd ${agentName}! De deal voor <strong>${address}</strong> is gesloten
    voor € ${price.toLocaleString("nl-NL")}.
  </p>
</div>`;
