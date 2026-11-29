export type SeedItemRecord = {
  id: string;
  code: string;
  name: string;
  size?: string | undefined;
  rate?: number | undefined;
  uom: string;
  category: "Items";
  status: "Active";
};

export type SeedUomRecord = {
  id: string;
  code: string;
  name: string;
  category: "UoM";
  status: "Active";
};

export type SeedPartyRecord = {
  id: string;
  code: string;
  name: string;
  category: "Party";
  partyType: "Customer" | "Vendor" | "Both";
  status: "Active";
};

export const SEED_UOM_RECORDS: SeedUomRecord[] = [
  {
    id: "seed-uom-roll",
    code: "UOM-ROLL",
    name: "ROLL",
    category: "UoM",
    status: "Active",
  },
  {
    id: "seed-uom-sheet",
    code: "UOM-SHEET",
    name: "SHEET",
    category: "UoM",
    status: "Active",
  },
  {
    id: "seed-uom-piece",
    code: "UOM-PIECE",
    name: "PIECE",
    category: "UoM",
    status: "Active",
  },
  {
    id: "seed-uom-kg",
    code: "UOM-KG",
    name: "KILOGRAM",
    category: "UoM",
    status: "Active",
  },
];

export const SEED_ITEM_RECORDS: SeedItemRecord[] = [
  {
    id: "seed-itm-01",
    code: "ITM-01",
    name: "ADHESIVE TAPE - ABRO MASKING",
    size: "1 INCH X 25 MTR",
    rate: 20.3,
    uom: "ROLL",
    category: "Items",
    status: "Active",
  },
  {
    id: "seed-itm-02",
    code: "ITM-02",
    name: "MUDA BOARD",
    size: "2.9 MM - 31X41 INCH",
    rate: 77.05,
    uom: "SHEET",
    category: "Items",
    status: "Active",
  },
  {
    id: "seed-itm-03",
    code: "ITM-03",
    name: "MUDA BOARD",
    size: "2.4 MM - 31X41 INCH",
    rate: 63.77,
    uom: "SHEET",
    category: "Items",
    status: "Active",
  },
  {
    id: "seed-itm-04",
    code: "ITM-04",
    name: "ADHESIVE TAPE - ABRO MASKING",
    size: "1 INCH X 25 MTR",
    rate: 20.3,
    uom: "ROLL",
    category: "Items",
    status: "Active",
  },
  {
    id: "seed-itm-05",
    code: "ITM-05",
    name: "MUDA BOARD",
    size: "2.4 MM - 25X36 INCH",
    rate: 43.7,
    uom: "SHEET",
    category: "Items",
    status: "Active",
  },
  {
    id: "seed-itm-06",
    code: "ITM-06",
    name: "ADHESIVE TAPE - ABRO MASKING",
    size: "1 INCH X 25 MTR",
    rate: 19.5,
    uom: "ROLL",
    category: "Items",
    status: "Active",
  },
  {
    id: "seed-itm-07",
    code: "ITM-07",
    name: "MUDA BOARD",
    size: "2.4 MM - 25X36 INCH",
    rate: 43.7,
    uom: "SHEET",
    category: "Items",
    status: "Active",
  },
  {
    id: "seed-itm-08",
    code: "ITM-08",
    name: "ADHESIVE TAPE - ABRO MASKING",
    size: "1 INCH X 25 MTR",
    rate: 19.5,
    uom: "ROLL",
    category: "Items",
    status: "Active",
  },
  {
    id: "seed-itm-09",
    code: "ITM-09",
    name: "ADHESIVE TAPE - ABRO MASKING",
    size: "1 INCH X 25 MTR",
    rate: 19.5,
    uom: "ROLL",
    category: "Items",
    status: "Active",
  },
  {
    id: "seed-itm-10",
    code: "ITM-10",
    name: "MUDA BOARD",
    size: "2.4 MM - 25X36 INCH",
    rate: 40.74,
    uom: "SHEET",
    category: "Items",
    status: "Active",
  },
  {
    id: "seed-itm-11",
    code: "ITM-11",
    name: "MAGNET",
    size: "15X2 MM",
    rate: 7.35,
    uom: "PIECE",
    category: "Items",
    status: "Active",
  },
  {
    id: "seed-itm-12",
    code: "ITM-12",
    name: "MAGNET",
    size: "10X1.5 MM",
    rate: 2.85,
    uom: "PIECE",
    category: "Items",
    status: "Active",
  },
  {
    id: "seed-itm-13",
    code: "ITM-13",
    name: "MUDA BOARD",
    size: "2.2 MM - 25X36 INCH",
    rate: 37.34,
    uom: "SHEET",
    category: "Items",
    status: "Active",
  },
  {
    id: "seed-itm-14",
    code: "ITM-14",
    name: "MUDA BOARD",
    size: "2.4 MM - 25X36 INCH",
    rate: 40.74,
    uom: "SHEET",
    category: "Items",
    status: "Active",
  },
  {
    id: "seed-itm-15",
    code: "ITM-15",
    name: "ADHESIVE TAPE - ABRO MASKING",
    size: "1 INCH X 25 MTR",
    rate: 23,
    uom: "ROLL",
    category: "Items",
    status: "Active",
  },
  {
    id: "seed-itm-16",
    code: "ITM-16",
    name: "MAGNET",
    size: "12X2 MM",
    rate: 4.25,
    uom: "PIECE",
    category: "Items",
    status: "Active",
  },
  {
    id: "seed-itm-17",
    code: "ITM-17",
    name: "ADHESIVE - JELLY GLUE FA-601",
    size: undefined,
    rate: 155,
    uom: "KILOGRAM",
    category: "Items",
    status: "Active",
  },
  {
    id: "seed-itm-18",
    code: "ITM-18",
    name: "MUDA BOARD",
    size: "2.4 MM - 25X36 INCH",
    rate: 41.41,
    uom: "SHEET",
    category: "Items",
    status: "Active",
  },
  {
    id: "seed-itm-19",
    code: "ITM-19",
    name: "MUDA BOARD",
    size: "1.9 MM - 25X36 INCH",
    rate: 32.97,
    uom: "SHEET",
    category: "Items",
    status: "Active",
  },
  {
    id: "seed-itm-20",
    code: "ITM-20",
    name: "MUDA BOARD",
    size: "2.4 MM - 25X36 INCH",
    rate: 41.41,
    uom: "SHEET",
    category: "Items",
    status: "Active",
  },
  {
    id: "seed-itm-21",
    code: "ITM-21",
    name: "MAGNET",
    size: "8X1.5 MM",
    rate: 2.5,
    uom: "PIECE",
    category: "Items",
    status: "Active",
  },
  {
    id: "seed-itm-22",
    code: "ITM-22",
    name: "MUDA BOARD",
    size: "2.2 MM - 31X41 INCH",
    rate: 54.88,
    uom: "SHEET",
    category: "Items",
    status: "Active",
  },
  {
    id: "seed-itm-23",
    code: "ITM-23",
    name: "MUDA BOARD",
    size: "2.4 MM - 31X41 INCH",
    rate: 59.86,
    uom: "SHEET",
    category: "Items",
    status: "Active",
  },
  {
    id: "seed-itm-24",
    code: "ITM-24",
    name: "MUDA BOARD",
    size: "2.9 MM - 31X41 INCH",
    rate: 72.34,
    uom: "SHEET",
    category: "Items",
    status: "Active",
  },
  {
    id: "seed-itm-25",
    code: "ITM-25",
    name: "MUDA BOARD",
    size: "2.4 MM - 31X41 INCH",
    rate: 59.86,
    uom: "SHEET",
    category: "Items",
    status: "Active",
  },
];

export const SEED_PARTY_RECORDS: SeedPartyRecord[] = [
  {
    id: "seed-pty-01",
    code: "VND-001",
    name: "Apex Packaging & Boards",
    category: "Party",
    partyType: "Vendor",
    status: "Active",
  },
  {
    id: "seed-pty-02",
    code: "VND-002",
    name: "National Adhesives & Tapes",
    category: "Party",
    partyType: "Vendor",
    status: "Active",
  },
];
