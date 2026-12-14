import type { Deal, Event } from '../../app/domain';

export function eventAvailable(event: Event, now: number) {
  return !event.endsAt || Date.parse(event.endsAt) > now;
}

export function dealAvailable(deal: Deal, now: number) {
  return deal.active && deal.stock > 0 &&
    Date.parse(deal.startsAt) <= now && Date.parse(deal.endsAt) > now;
}

export function selectPromotion(events: Event[], deals: Deal[], now: number) {
  for (const event of events) {
    if (!event.dealId || !eventAvailable(event, now)) continue;
    const deal = deals.find(
      item => item.id === event.dealId && dealAvailable(item, now),
    );
    if (deal) return { event, deal };
  }
  return { event: undefined, deal: undefined };
}
