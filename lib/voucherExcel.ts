// Reads a hotel voucher out of an Excel/CSV sheet, in the browser, and
// builds the matching template. The parser is layout-tolerant:
//  • "Label | value" pairs anywhere in a row (several per row is fine), or
//    "Label: value" in a single cell.
//  • A guests table: a header row with a Name column and a Passport column,
//    one guest per row underneath until a blank row.
//  • A hotels table: a header row with a Hotel Name column plus any of Room
//    Type / City / Address / Ref No / Check In / Check Out / Rooms / Nights.
//  • Holiday Package / Transfer Detail: value to the right, or a list of
//    items in the cells below the label.
// Labels are matched case/space/punctuation-insensitively against aliases.
import * as XLSX from "xlsx";
import type { HotelVoucherInput, VoucherGuest, VoucherHotel } from "@/lib/api";

type Scalar = Exclude<keyof HotelVoucherInput, "guests" | "hotels">;

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

const FIELD_ALIASES: Record<Scalar, string[]> = {
  voucherNo: ["voucher no", "voucher number", "voucher", "voucher #"],
  date: ["date", "voucher date", "issue date"],
  agent: ["agent", "agent name", "agency"],
  country: ["country", "destination country"],
  nationality: ["nationality"],
  adults: ["adults", "adult", "no of adults", "adult pax"],
  children: ["children", "child", "kids", "no of children", "child pax"],
  contactPerson: ["contact person", "contact", "contact no", "contact number"],
  meetingPoint: ["meeting point", "pickup point", "pick up point"],
  boardName: ["board name", "board", "pickup board", "name on board"],
  arrival: ["arrival", "arrival date", "arrival date time", "arrival datetime", "arrival time"],
  arrivalFlight: ["arrival flight", "arrival flight no", "arrival flight number", "arr flight"],
  departure: ["departure", "departure date", "departure date time", "departure datetime", "departure time"],
  departureFlight: ["departure flight", "departure flight no", "departure flight number", "dep flight"],
  specialRequirements: ["special requirements", "special requirement", "special requirements if any", "remarks", "special request"],
  holidayPackage: ["holiday package", "holiday packages", "package", "packages", "tours", "sightseeing"],
  transferDetail: ["transfer detail", "transfer details", "transfers", "transfer"],
};

// Guest name can be one column, or Given Name + Surname (joined as
// "Given Surname", same as the passport scan fills it).
type GuestCol = keyof VoucherGuest | "givenName" | "surname";
const GUEST_ALIASES: Record<GuestCol, string[]> = {
  name: ["name", "guest name", "customer name", "passenger name", "pax name", "full name", "guest", "name as per passport"],
  givenName: ["given name", "given names", "first name", "firstname"],
  surname: ["surname", "last name", "lastname", "family name"],
  passportNo: ["passport no", "passport number", "passport", "pp no", "pp number", "pp", "passport num"],
};

const HOTEL_ALIASES: Record<keyof VoucherHotel, string[]> = {
  hotelName: ["hotel name", "hotel"],
  roomType: ["room type", "room category", "category"],
  city: ["city", "location"],
  address: ["address", "hotel address"],
  refNo: ["ref no", "ref", "reference", "reference no", "confirmation no", "confirmation"],
  checkIn: ["check in", "checkin", "check in date"],
  checkOut: ["check out", "checkout", "check out date"],
  rooms: ["rooms", "no of rooms", "room"],
  nights: ["nights", "no of nights", "night"],
};

function lookup<K extends string>(aliases: Record<K, string[]>): Map<string, K> {
  const m = new Map<string, K>();
  for (const k of Object.keys(aliases) as K[]) for (const a of aliases[k]) m.set(norm(a), k);
  return m;
}
const FIELD_BY_LABEL = lookup(FIELD_ALIASES);
const GUEST_BY_LABEL = lookup(GUEST_ALIASES);
const HOTEL_BY_LABEL = lookup(HOTEL_ALIASES);

// ---- cell values -----------------------------------------------------------

type DateParts = { y: number; m: number; d: number; H: number; M: number; hasTime: boolean };
type Cell = { text: string; date?: DateParts };

const pad = (n: number) => String(n).padStart(2, "0");

function partsFromText(s: string): DateParts | undefined {
  const t = s.trim();
  // yyyy-mm-dd[ T]HH:MM
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?/.exec(t);
  if (m) return { y: +m[1], m: +m[2], d: +m[3], H: +(m[4] || 0), M: +(m[5] || 0), hasTime: !!m[4] };
  // dd-mm-yyyy [HH:MM [am/pm]] — Indian day-first order
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(?:[ ,T]+(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)?)?/i.exec(t);
  if (m) {
    let H = +(m[4] || 0);
    if (m[6]) H = (H % 12) + (m[6].toLowerCase() === "pm" ? 12 : 0);
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    return { y, m: +m[2], d: +m[1], H, M: +(m[5] || 0), hasTime: !!m[4] };
  }
  // "12 Dec 2026 10:30" etc. — let the browser try, only if it has a month name.
  if (/[a-z]{3}/i.test(t)) {
    const dt = new Date(t);
    if (!isNaN(dt.getTime()) && dt.getFullYear() > 1900) {
      return { y: dt.getFullYear(), m: dt.getMonth() + 1, d: dt.getDate(), H: dt.getHours(), M: dt.getMinutes(), hasTime: /\d:\d/.test(t) };
    }
  }
  return undefined;
}

function validParts(p: DateParts | undefined): p is DateParts {
  return !!p && p.m >= 1 && p.m <= 12 && p.d >= 1 && p.d <= 31 && p.y > 1900;
}

function asDate(c: Cell | undefined): string {
  const p = c?.date ?? (c ? partsFromText(c.text) : undefined);
  return validParts(p) ? `${p.y}-${pad(p.m)}-${pad(p.d)}` : c?.text ?? "";
}

function asDateTime(c: Cell | undefined): string {
  const p = c?.date ?? (c ? partsFromText(c.text) : undefined);
  return validParts(p) ? `${p.y}-${pad(p.m)}-${pad(p.d)}T${pad(p.H)}:${pad(p.M)}` : "";
}

function sheetGrid(ws: XLSX.WorkSheet): Cell[][] {
  const ref = ws["!ref"];
  if (!ref) return [];
  const r = XLSX.utils.decode_range(ref);
  const grid: Cell[][] = [];
  for (let R = r.s.r; R <= r.e.r; R++) {
    const row: Cell[] = [];
    for (let C = r.s.c; C <= r.e.c; C++) {
      const cell = ws[XLSX.utils.encode_cell({ r: R, c: C })] as XLSX.CellObject | undefined;
      if (!cell || cell.v == null || cell.t === "z" || cell.t === "e") {
        row.push({ text: "" });
        continue;
      }
      if (cell.t === "n" && cell.z && XLSX.SSF.is_date(cell.z)) {
        const p = XLSX.SSF.parse_date_code(cell.v as number);
        const hasTime = (cell.v as number) % 1 !== 0;
        row.push({ text: cell.w ?? String(cell.v), date: { y: p.y, m: p.m, d: p.d, H: p.H, M: p.M, hasTime } });
        continue;
      }
      if (cell.t === "d" && cell.v instanceof Date) {
        const d = cell.v;
        row.push({ text: cell.w ?? d.toISOString(), date: { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate(), H: d.getHours(), M: d.getMinutes(), hasTime: true } });
        continue;
      }
      // Numbers keep their raw value (no "1,234" / rounding from the format).
      const text = cell.t === "n" ? String(cell.v) : String(cell.w ?? cell.v);
      row.push({ text: text.trim() });
    }
    grid.push(row);
  }
  return grid;
}

// ---- parsing ---------------------------------------------------------------

export type VoucherExcelResult = {
  fields: Partial<Record<Scalar, string>>;
  guests: VoucherGuest[];
  hotels: VoucherHotel[];
};

const isBlankRow = (row: Cell[]) => row.every((c) => !c.text);

function headerColumns<K extends string>(row: Cell[], byLabel: Map<string, K>): Map<K, number> {
  const cols = new Map<K, number>();
  row.forEach((c, i) => {
    const k = byLabel.get(norm(c.text));
    if (k && !cols.has(k)) cols.set(k, i);
  });
  return cols;
}

// Label text with a trailing ":" and an optional "Label: value" split.
function splitLabel(text: string): { label: string; inline: string } {
  const m = /^([^:]{1,40}):\s*(.*)$/s.exec(text);
  return m ? { label: m[1], inline: m[2].trim() } : { label: text, inline: "" };
}

function setScalar(out: VoucherExcelResult, key: Scalar, cell: Cell | undefined, raw: string) {
  if (out.fields[key]) return; // first occurrence wins
  let v: string;
  if (key === "date") v = asDate(cell ?? { text: raw });
  else if (key === "arrival" || key === "departure") v = asDateTime(cell ?? { text: raw });
  else v = raw;
  if (v) out.fields[key] = v;
}

function parseGrid(grid: Cell[][], out: VoucherExcelResult) {
  for (let r = 0; r < grid.length; r++) {
    const row = grid[r];

    // Guests table?
    const g = headerColumns(row, GUEST_BY_LABEL);
    if ((g.has("name") || g.has("givenName") || g.has("surname")) && g.has("passportNo")) {
      for (r = r + 1; r < grid.length && !isBlankRow(grid[r]); r++) {
        const cells = grid[r];
        const col = (k: GuestCol) => (g.has(k) ? cells[g.get(k)!]?.text ?? "" : "");
        const name = col("name") || [col("givenName"), col("surname")].filter(Boolean).join(" ");
        const guest: VoucherGuest = {
          name: name.replace(/\s+/g, " ").trim(),
          passportNo: (cells[g.get("passportNo")!]?.text ?? "").toUpperCase().replace(/\s+/g, ""),
        };
        if (guest.name || guest.passportNo) out.guests.push(guest);
      }
      continue;
    }

    // Hotels table?
    const h = headerColumns(row, HOTEL_BY_LABEL);
    if (h.has("hotelName") && h.size >= 2) {
      for (r = r + 1; r < grid.length && !isBlankRow(grid[r]); r++) {
        const cells = grid[r];
        const get = (k: keyof VoucherHotel) => (h.has(k) ? cells[h.get(k)!] : undefined);
        const hotel: VoucherHotel = {
          hotelName: get("hotelName")?.text ?? "",
          roomType: get("roomType")?.text ?? "",
          city: get("city")?.text ?? "",
          address: get("address")?.text ?? "",
          refNo: get("refNo")?.text ?? "",
          checkIn: get("checkIn") ? asDate(get("checkIn")) : "",
          checkOut: get("checkOut") ? asDate(get("checkOut")) : "",
          rooms: get("rooms")?.text ?? "",
          nights: get("nights")?.text ?? "",
        };
        if (!hotel.nights && hotel.checkIn && hotel.checkOut) {
          const n = Math.round((Date.parse(hotel.checkOut) - Date.parse(hotel.checkIn)) / 86_400_000);
          if (n > 0) hotel.nights = String(n);
        }
        if (hotel.hotelName) out.hotels.push(hotel);
      }
      continue;
    }

    // "Label | value" pairs.
    for (let c = 0; c < row.length; c++) {
      if (!row[c].text) continue;
      const { label, inline } = splitLabel(row[c].text);
      const key = FIELD_BY_LABEL.get(norm(label));
      if (!key) continue;

      if (inline) {
        setScalar(out, key, undefined, inline);
        continue;
      }
      // Next non-empty cell to the right that isn't itself a label.
      let vc = c + 1;
      while (vc < row.length && !row[vc].text) vc++;
      const valueCell = vc < row.length && !FIELD_BY_LABEL.has(norm(splitLabel(row[vc].text).label)) ? row[vc] : undefined;

      if (key === "holidayPackage" || key === "transferDetail") {
        if (out.fields[key]) continue;
        const lines: string[] = [];
        if (valueCell) {
          lines.push(...valueCell.text.split(/\r?\n/));
          // Continuation rows: label column empty, value column filled.
          for (let rr = r + 1; rr < grid.length && !grid[rr][c]?.text && grid[rr][vc]?.text; rr++) lines.push(grid[rr][vc].text);
        } else {
          // List under the label, same column, until a blank cell.
          for (let rr = r + 1; rr < grid.length && grid[rr][c]?.text; rr++) {
            if (FIELD_BY_LABEL.has(norm(splitLabel(grid[rr][c].text).label))) break;
            lines.push(grid[rr][c].text);
          }
        }
        const v = lines.map((l) => l.trim()).filter(Boolean).join("\n");
        if (v) out.fields[key] = v;
        if (valueCell) c = vc;
        continue;
      }

      if (valueCell) {
        setScalar(out, key, valueCell, valueCell.text);
        c = vc;
      }
    }
  }
}

export async function readVoucherExcel(file: File): Promise<VoucherExcelResult> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { cellNF: true, cellDates: false, dense: false });
  const out: VoucherExcelResult = { fields: {}, guests: [], hotels: [] };
  for (const name of wb.SheetNames) parseGrid(sheetGrid(wb.Sheets[name]), out);
  return out;
}

// ---- template --------------------------------------------------------------

export function downloadVoucherTemplate() {
  const rows: (string | number)[][] = [
    ["HOTEL VOUCHER"],
    [],
    ["Voucher No", "", "Date", "07-12-2026"],
    ["Agent", "Ambaari Tours & Travels", "Country", "Thailand"],
    ["Nationality", "Indian", "Adults", 2],
    ["Children", 0, "Contact Person", "Mr. Somchai - +66 81 234 5678"],
    ["Meeting Point", "BKK Airport Gate No.3", "Board Name", "Mr. Ravi Kumar"],
    ["Arrival", "20-12-2026 06:30", "Arrival Flight No.", "6E-1213"],
    ["Departure", "25-12-2026 22:15", "Departure Flight No.", "FD-137"],
    ["Special Requirements", "Honeymoon couple - early check-in if possible"],
    [],
    ["Name", "Passport No"],
    ["Ravi Kumar", "N1234567"],
    ["Anitha Kumar", "N7654321"],
    [],
    ["Hotel Name", "Room Type", "City", "Address", "Ref No.", "Check In", "Check Out", "Rooms", "Nights"],
    ["Hotel A", "Deluxe Room", "Pattaya", "Beach Road, Pattaya", "PTY-001", "20-12-2026", "23-12-2026", 1, 3],
    ["Hotel B", "Superior Room", "Bangkok", "Sukhumvit Soi 11", "BKK-002", "23-12-2026", "25-12-2026", 1, 2],
    [],
    ["Holiday Package"],
    ["Coral Island Tour With Lunch — Pattaya"],
    ["Safari World + Marine Park — Bangkok"],
    [],
    ["Transfer Detail"],
    ["Bangkok BKK Airport to Pattaya Hotel"],
    ["Pattaya Hotel to Bangkok Hotel"],
    ["Bangkok Hotel to BKK Airport"],
  ];
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws["!cols"] = [{ wch: 24 }, { wch: 30 }, { wch: 22 }, { wch: 30 }, { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 8 }, { wch: 8 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Voucher");
  XLSX.writeFile(wb, "hotel-voucher-template.xlsx");
}
