import { z } from 'zod';

export const LinieFacturaSchema = z.object({
  descriere: z.string(),
  cantitate: z.number(),
  pretUnitar: z.number(),
  cotaTVA: z.number(),
  valoare: z.number(),
  tva: z.number(),
});

export const FacturaExtrasaSchema = z.object({
  furnizor: z.object({ nume: z.string(), cui: z.string() }),
  client: z.object({ nume: z.string(), cui: z.string() }),
  serie: z.string().nullable(),
  numar: z.string(),
  dataEmitere: z.string(),
  dataScadenta: z.string().nullable(),
  linii: z.array(LinieFacturaSchema),
  totaluriPerCota: z.array(z.object({ cota: z.number(), baza: z.number(), tva: z.number() })),
  totalFaraTVA: z.number(),
  totalTVA: z.number(),
  total: z.number(),
  moneda: z.string(),
  incredereScazuta: z.array(z.string()),
});

export const RezultatExtractieSchema = z.object({
  esteFactura: z.boolean(),
  motiv: z.string().nullable(),
  factura: FacturaExtrasaSchema.nullable(),
});

export const SpvSchema = z.object({
  stare: z.enum(['netrimisa', 'in_curs', 'trimisa', 'eroare']),
  idIncarcare: z.string().nullable(),
  mesaj: z.string().nullable(),
});

export const FacturaEmisaSchema = FacturaExtrasaSchema.extend({
  id: z.string(),
  dataIncasarii: z.string().nullable(),
  proiect: z.string().nullable().default(null),
  spv: SpvSchema.default(() => ({ stare: 'netrimisa' as const, idIncarcare: null, mesaj: null })),
  produseLinii: z.array(z.string().nullable()).nullable().default(null),
  judetClient: z.string().nullable().default(null),
});

export type LinieFactura = z.infer<typeof LinieFacturaSchema>;
export type FacturaExtrasa = z.infer<typeof FacturaExtrasaSchema>;
export type Spv = z.infer<typeof SpvSchema>;
export type FacturaEmisa = z.infer<typeof FacturaEmisaSchema>;
export type RezultatExtractie = z.infer<typeof RezultatExtractieSchema>;

export interface EroareValidare {
  camp: string;
  mesaj: string;
  nivel: 'rosu' | 'galben';
}

export const CheltuialaSchema = z.object({
  id: z.string(),
  proiect: z.string(),
  descriere: z.string(),
  furnizor: z.string().nullable(),
  suma: z.number(),
  data: z.string(),
  areXml: z.boolean().default(false),
});

export type Cheltuiala = z.infer<typeof CheltuialaSchema>;

export const ProdusSchema = z.object({
  id: z.string(),
  nume: z.string(),
  cod: z.string().nullable(),
  pretUnitar: z.number(),
  cotaTVA: z.number(),
  pragAlerta: z.number().nullable(),
  contVanzare: z.string().nullable().default(null),
});

export const MiscareStocSchema = z.object({
  id: z.string(),
  produsId: z.string(),
  tip: z.enum(['intrare', 'iesire']),
  cantitate: z.number(),
  data: z.string(),
  motiv: z.string(),
});

export type Produs = z.infer<typeof ProdusSchema>;
export type MiscareStoc = z.infer<typeof MiscareStocSchema>;
