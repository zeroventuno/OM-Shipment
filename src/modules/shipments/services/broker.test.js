import { describe, expect, it } from 'vitest';
import { billingAddressId, customerBroker, forwarderAddress, looksLikeBroker } from './broker';

const addr = { id: 'b', label: ' Broker Pte Ltd ', address_line1: '1 Test Road', address_line2: '#02', address_line3: null, postal_code: '123 456', city: 'Singapore', country: 'Singapura', contact_name: 'Ann', phone: '+65 1' };

describe('customerBroker', () => {
    it('usa o endereço marcado, com o nome do endereço como nome do broker', () => {
        const r = customerBroker({ broker_address_id: 'b', broker_delivery: true }, [{ id: 'x' }, addr]);
        expect(r.delivery).toBe(true);
        expect(r.party).toMatchObject({ name: 'Broker Pte Ltd', address: '1 Test Road, #02', country: 'Singapura', contact: 'Ann' });
        expect(customerBroker({ broker_address_id: 'b', broker_delivery: false }, [addr]).delivery).toBe(false);
    });
    it('sem broker, ou com o endereço apagado, é null', () => {
        expect(customerBroker({ broker_address_id: null }, [addr])).toBeNull();
        expect(customerBroker({ broker_address_id: 'z' }, [addr])).toBeNull();
        expect(customerBroker(null, [])).toBeNull();
    });
});

it('looksLikeBroker: fatura no mesmo país e CEP do broker', () => {
    expect(looksLikeBroker({ postal_code: '123456', country: 'Singapura' }, addr)).toBe(true);
    expect(looksLikeBroker({ postal_code: '60111', country: 'Indonésia' }, addr)).toBe(false);
    expect(looksLikeBroker({ postal_code: '', country: 'Singapura' }, { ...addr, postal_code: '' })).toBe(false);
});

describe('endereço da fatura e do despachante', () => {
    const shop = { id: 's', label: 'Shop', address_line1: 'Jl. Test 1', postal_code: '60111', city: 'Surabaya', country: 'Indonésia' };
    const c = { broker_address_id: 'b', postal_code: '123456', country: 'Singapura' };
    it('principal igual ao do broker: usa o único outro endereço', () => {
        const b = customerBroker(c, [addr, shop]);
        expect(billingAddressId(c, [addr, shop], b)).toBe('s');
        expect(billingAddressId(c, [addr, shop, { ...shop, id: 't' }], b)).toBe('');
        expect(billingAddressId({ ...c, postal_code: '60111', country: 'Indonésia' }, [addr, shop], b)).toBe('');
        expect(billingAddressId(c, [addr, shop], null)).toBe('');
    });
    it('o endereço marcado para a fatura vence, com ou sem broker', () => {
        expect(billingAddressId({ ...c, billing_address_id: 's' }, [addr, shop, { ...shop, id: 't' }], null)).toBe('s');
        expect(billingAddressId({ billing_address_id: 'apagado' }, [shop], null)).toBe('');
    });
    it('despachante: o broker da ficha, senão o endereço preferido', () => {
        expect(forwarderAddress(c, [shop, addr])?.id).toBe('b');
        expect(forwarderAddress({}, [shop, { ...addr, is_default: true }])?.id).toBe('b');
        expect(forwarderAddress({}, [shop])).toBeNull();
    });
});
