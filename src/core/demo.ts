/** The demo portfolio. Every company and property here is invented. */
import type { Counterparty, PropertyData, Role } from './types';

type ExposureRow = [name: string, role: Role, exposure: number, basis: string];

function property(name: string, reserve: number, rows: ExposureRow[]): PropertyData {
  const counterparties = rows.map(
    ([company, role, exposure, basis], i): Counterparty => ({ id: `c${i + 1}`, name: company, role, exposure, basis }),
  );
  return { v: 1, name, reserve, counterparties };
}

export const DEMO_PROPERTIES: PropertyData[] = [
  property('Wrenwood Court Apartments', 60000, [
    ['Corbel Mechanical LLC', 'vendor', 72000, 'Roof chiller re-bid and deposit'],
  ]),
  property('Larkspur Plaza', 85000, [
    ['Corbel Mechanical', 'vendor', 38000, 'HVAC mobilization'],
    ['Mallow & Reed Cafe LLC', 'tenant', 27000, '3 months rent'],
  ]),
  property('Fellstone Lofts', 40000, [
    ['CORBEL MECHANICAL, L.L.C.', 'vendor', 52000, 'Boiler re-bid and deposit'],
    ['Bramble Ridge Roofing Co', 'vendor', 15000, 'Membrane re-bid'],
  ]),
  property('Thistlebank Row Offices', 50000, [
    ['Bramble Ridge Roofing, Inc.', 'vendor', 15000, 'Flashing repair re-bid'],
    ['Mallow and Reed Cafe', 'tenant', 18000, '3 months kiosk rent'],
    ['Corbel Medical Group', 'tenant', 22000, '3 months clinic rent'],
  ]),
];

export const DEMO_TICKETS: string[] = [
  'Mallow & Reed Cafe asked for rent forbearance for Q1',
  'Quarterly HVAC service scheduled with Corbel Mechanical',
  'Bramble Ridge Roofing submitted lien waiver for winter inspection',
  'Corbel Medical Group lease renewal signed',
  'Roof membrane delivery delayed by supplier',
  'Elevator inspection passed at Fellstone',
];
