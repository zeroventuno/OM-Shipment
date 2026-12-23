/*
 * Broker intermediário do cliente: um endereço da ficha que recebe a
 * mercadoria (ou só cuida da alfândega) no lugar do cliente final.
 */

/** Endereço da ficha → parte dos documentos; o nome do broker é o nome do endereço. */
export const brokerParty = (a) => ({
    name: a.label?.trim() || '',
    address: [a.address_line1, a.address_line2, a.address_line3].filter(Boolean).join(', '),
    postal_code: a.postal_code || '',
    city: a.city || '',
    country: a.country || '',
    tax_id: '',
    contact: a.contact_name || '',
    phone: a.phone || '',
    email: '',
});

/** Broker do cliente: { party, delivery } ou null se não usamos broker. */
export function customerBroker(customer, addresses) {
    const a = customer?.broker_address_id && (addresses || []).find((x) => x.id === customer.broker_address_id);
    return a ? { party: brokerParty(a), delivery: customer.broker_delivery !== false } : null;
}

/**
 * Endereço da fatura para começar: o marcado na ficha; sem marca, o principal.
 * Se o principal é o do broker e a ficha tem um único outro endereço, é esse
 * (o do cliente final).
 * Devolve o id do endereço, ou '' para o principal.
 */
export function billingAddressId(customer, addresses, broker) {
    if ((addresses || []).some((a) => a.id === customer?.billing_address_id)) return customer.billing_address_id;
    if (!broker || !looksLikeBroker(customer, broker.party)) return '';
    const others = (addresses || []).filter((a) => a.id !== customer.broker_address_id && !looksLikeBroker(a, broker.party));
    return others.length === 1 ? others[0].id : '';
}

/** Endereço para sugerir ao escolher o despachante: o do broker, ou o de envio preferido. */
export const forwarderAddress = (customer, addresses) =>
    (addresses || []).find((a) => a.id === customer?.broker_address_id) || (addresses || []).find((a) => a.is_default) || null;

const norm = (v) => String(v || '').toLowerCase().normalize('NFD').replace(/[^\p{L}\p{N}]/gu, '');

/** O endereço da fatura parece ser o do broker (mesmo país e mesmo CEP). */
export const looksLikeBroker = (billing, broker) =>
    !!norm(broker?.postal_code) && norm(billing?.postal_code) === norm(broker.postal_code) && norm(billing?.country) === norm(broker.country);
