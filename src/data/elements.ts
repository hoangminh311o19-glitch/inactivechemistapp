// Dữ liệu 118 nguyên tố. Mỗi dòng: Z,Ký hiệu,Tên EN,Tên VI,Nguyên tử khối,Độ âm điện (Pauling),Cấu hình e
// Vị trí trong bảng và phân loại được suy ra từ Z (xem bên dưới) để dữ liệu gọn và ít sai sót.

export type Category =
  | 'alkali'
  | 'alkaline'
  | 'transition'
  | 'post-transition'
  | 'metalloid'
  | 'nonmetal'
  | 'halogen'
  | 'noble'
  | 'lanthanide'
  | 'actinide'

export interface Element {
  z: number
  symbol: string
  name: string
  nameVi: string
  mass: number
  /** Độ âm điện Pauling; null nếu chưa xác định */
  en: number | null
  config: string
  category: Category
  /** Hàng/cột trên lưới hiển thị (1-based); lantan/actini ở hàng 9/10 */
  row: number
  col: number
}

const RAW = `
1,H,Hydrogen,Hiđro,1.008,2.20,1s1
2,He,Helium,Heli,4.0026,,1s2
3,Li,Lithium,Liti,6.94,0.98,[He] 2s1
4,Be,Beryllium,Beri,9.0122,1.57,[He] 2s2
5,B,Boron,Bo,10.81,2.04,[He] 2s2 2p1
6,C,Carbon,Cacbon,12.011,2.55,[He] 2s2 2p2
7,N,Nitrogen,Nitơ,14.007,3.04,[He] 2s2 2p3
8,O,Oxygen,Oxi,15.999,3.44,[He] 2s2 2p4
9,F,Fluorine,Flo,18.998,3.98,[He] 2s2 2p5
10,Ne,Neon,Neon,20.180,,[He] 2s2 2p6
11,Na,Sodium,Natri,22.990,0.93,[Ne] 3s1
12,Mg,Magnesium,Magie,24.305,1.31,[Ne] 3s2
13,Al,Aluminium,Nhôm,26.982,1.61,[Ne] 3s2 3p1
14,Si,Silicon,Silic,28.085,1.90,[Ne] 3s2 3p2
15,P,Phosphorus,Photpho,30.974,2.19,[Ne] 3s2 3p3
16,S,Sulfur,Lưu huỳnh,32.06,2.58,[Ne] 3s2 3p4
17,Cl,Chlorine,Clo,35.45,3.16,[Ne] 3s2 3p5
18,Ar,Argon,Agon,39.948,,[Ne] 3s2 3p6
19,K,Potassium,Kali,39.098,0.82,[Ar] 4s1
20,Ca,Calcium,Canxi,40.078,1.00,[Ar] 4s2
21,Sc,Scandium,Scanđi,44.956,1.36,[Ar] 3d1 4s2
22,Ti,Titanium,Titan,47.867,1.54,[Ar] 3d2 4s2
23,V,Vanadium,Vanadi,50.942,1.63,[Ar] 3d3 4s2
24,Cr,Chromium,Crom,51.996,1.66,[Ar] 3d5 4s1
25,Mn,Manganese,Mangan,54.938,1.55,[Ar] 3d5 4s2
26,Fe,Iron,Sắt,55.845,1.83,[Ar] 3d6 4s2
27,Co,Cobalt,Coban,58.933,1.88,[Ar] 3d7 4s2
28,Ni,Nickel,Niken,58.693,1.91,[Ar] 3d8 4s2
29,Cu,Copper,Đồng,63.546,1.90,[Ar] 3d10 4s1
30,Zn,Zinc,Kẽm,65.38,1.65,[Ar] 3d10 4s2
31,Ga,Gallium,Gali,69.723,1.81,[Ar] 3d10 4s2 4p1
32,Ge,Germanium,Gecmani,72.630,2.01,[Ar] 3d10 4s2 4p2
33,As,Arsenic,Asen,74.922,2.18,[Ar] 3d10 4s2 4p3
34,Se,Selenium,Selen,78.971,2.55,[Ar] 3d10 4s2 4p4
35,Br,Bromine,Brom,79.904,2.96,[Ar] 3d10 4s2 4p5
36,Kr,Krypton,Kripton,83.798,3.00,[Ar] 3d10 4s2 4p6
37,Rb,Rubidium,Rubidi,85.468,0.82,[Kr] 5s1
38,Sr,Strontium,Stronti,87.62,0.95,[Kr] 5s2
39,Y,Yttrium,Ytri,88.906,1.22,[Kr] 4d1 5s2
40,Zr,Zirconium,Zirconi,91.224,1.33,[Kr] 4d2 5s2
41,Nb,Niobium,Niobi,92.906,1.6,[Kr] 4d4 5s1
42,Mo,Molybdenum,Molipđen,95.95,2.16,[Kr] 4d5 5s1
43,Tc,Technetium,Tecneti,98,1.9,[Kr] 4d5 5s2
44,Ru,Ruthenium,Rutheni,101.07,2.2,[Kr] 4d7 5s1
45,Rh,Rhodium,Rođi,102.91,2.28,[Kr] 4d8 5s1
46,Pd,Palladium,Paladi,106.42,2.20,[Kr] 4d10
47,Ag,Silver,Bạc,107.87,1.93,[Kr] 4d10 5s1
48,Cd,Cadmium,Cađimi,112.41,1.69,[Kr] 4d10 5s2
49,In,Indium,Indi,114.82,1.78,[Kr] 4d10 5s2 5p1
50,Sn,Tin,Thiếc,118.71,1.96,[Kr] 4d10 5s2 5p2
51,Sb,Antimony,Antimon,121.76,2.05,[Kr] 4d10 5s2 5p3
52,Te,Tellurium,Telu,127.60,2.1,[Kr] 4d10 5s2 5p4
53,I,Iodine,Iot,126.90,2.66,[Kr] 4d10 5s2 5p5
54,Xe,Xenon,Xenon,131.29,2.6,[Kr] 4d10 5s2 5p6
55,Cs,Caesium,Xesi,132.91,0.79,[Xe] 6s1
56,Ba,Barium,Bari,137.33,0.89,[Xe] 6s2
57,La,Lanthanum,Lantan,138.91,1.10,[Xe] 5d1 6s2
58,Ce,Cerium,Xeri,140.12,1.12,[Xe] 4f1 5d1 6s2
59,Pr,Praseodymium,Praseođim,140.91,1.13,[Xe] 4f3 6s2
60,Nd,Neodymium,Neođim,144.24,1.14,[Xe] 4f4 6s2
61,Pm,Promethium,Prometi,145,1.13,[Xe] 4f5 6s2
62,Sm,Samarium,Samari,150.36,1.17,[Xe] 4f6 6s2
63,Eu,Europium,Europi,151.96,1.2,[Xe] 4f7 6s2
64,Gd,Gadolinium,Gađolini,157.25,1.2,[Xe] 4f7 5d1 6s2
65,Tb,Terbium,Tebi,158.93,1.1,[Xe] 4f9 6s2
66,Dy,Dysprosium,Dysprosi,162.50,1.22,[Xe] 4f10 6s2
67,Ho,Holmium,Honmi,164.93,1.23,[Xe] 4f11 6s2
68,Er,Erbium,Erbi,167.26,1.24,[Xe] 4f12 6s2
69,Tm,Thulium,Tuli,168.93,1.25,[Xe] 4f13 6s2
70,Yb,Ytterbium,Yterbi,173.05,1.1,[Xe] 4f14 6s2
71,Lu,Lutetium,Luteti,174.97,1.27,[Xe] 4f14 5d1 6s2
72,Hf,Hafnium,Hafni,178.49,1.3,[Xe] 4f14 5d2 6s2
73,Ta,Tantalum,Tantan,180.95,1.5,[Xe] 4f14 5d3 6s2
74,W,Tungsten,Vonfram,183.84,2.36,[Xe] 4f14 5d4 6s2
75,Re,Rhenium,Reni,186.21,1.9,[Xe] 4f14 5d5 6s2
76,Os,Osmium,Osmi,190.23,2.2,[Xe] 4f14 5d6 6s2
77,Ir,Iridium,Iriđi,192.22,2.20,[Xe] 4f14 5d7 6s2
78,Pt,Platinum,Platin,195.08,2.28,[Xe] 4f14 5d9 6s1
79,Au,Gold,Vàng,196.97,2.54,[Xe] 4f14 5d10 6s1
80,Hg,Mercury,Thủy ngân,200.59,2.00,[Xe] 4f14 5d10 6s2
81,Tl,Thallium,Tali,204.38,1.62,[Xe] 4f14 5d10 6s2 6p1
82,Pb,Lead,Chì,207.2,2.33,[Xe] 4f14 5d10 6s2 6p2
83,Bi,Bismuth,Bitmut,208.98,2.02,[Xe] 4f14 5d10 6s2 6p3
84,Po,Polonium,Poloni,209,2.0,[Xe] 4f14 5d10 6s2 6p4
85,At,Astatine,Atatin,210,2.2,[Xe] 4f14 5d10 6s2 6p5
86,Rn,Radon,Radon,222,2.2,[Xe] 4f14 5d10 6s2 6p6
87,Fr,Francium,Franxi,223,0.7,[Rn] 7s1
88,Ra,Radium,Radi,226,0.9,[Rn] 7s2
89,Ac,Actinium,Actini,227,1.1,[Rn] 6d1 7s2
90,Th,Thorium,Tori,232.04,1.3,[Rn] 6d2 7s2
91,Pa,Protactinium,Protactini,231.04,1.5,[Rn] 5f2 6d1 7s2
92,U,Uranium,Urani,238.03,1.38,[Rn] 5f3 6d1 7s2
93,Np,Neptunium,Neptuni,237,1.36,[Rn] 5f4 6d1 7s2
94,Pu,Plutonium,Plutoni,244,1.28,[Rn] 5f6 7s2
95,Am,Americium,Amerixi,243,1.13,[Rn] 5f7 7s2
96,Cm,Curium,Curi,247,1.28,[Rn] 5f7 6d1 7s2
97,Bk,Berkelium,Beckeli,247,1.3,[Rn] 5f9 7s2
98,Cf,Californium,Califoni,251,1.3,[Rn] 5f10 7s2
99,Es,Einsteinium,Einsteini,252,1.3,[Rn] 5f11 7s2
100,Fm,Fermium,Fermi,257,1.3,[Rn] 5f12 7s2
101,Md,Mendelevium,Menđelevi,258,1.3,[Rn] 5f13 7s2
102,No,Nobelium,Nobeli,259,1.3,[Rn] 5f14 7s2
103,Lr,Lawrencium,Lorenxi,266,1.3,[Rn] 5f14 7s2 7p1
104,Rf,Rutherfordium,Rutherfordi,267,,[Rn] 5f14 6d2 7s2
105,Db,Dubnium,Dubni,268,,[Rn] 5f14 6d3 7s2
106,Sg,Seaborgium,Seaborgi,269,,[Rn] 5f14 6d4 7s2
107,Bh,Bohrium,Bohri,270,,[Rn] 5f14 6d5 7s2
108,Hs,Hassium,Hassi,277,,[Rn] 5f14 6d6 7s2
109,Mt,Meitnerium,Meitneri,278,,[Rn] 5f14 6d7 7s2
110,Ds,Darmstadtium,Darmstadti,281,,[Rn] 5f14 6d8 7s2
111,Rg,Roentgenium,Roentgeni,282,,[Rn] 5f14 6d9 7s2
112,Cn,Copernicium,Copernixi,285,,[Rn] 5f14 6d10 7s2
113,Nh,Nihonium,Nihoni,286,,[Rn] 5f14 6d10 7s2 7p1
114,Fl,Flerovium,Flerovi,289,,[Rn] 5f14 6d10 7s2 7p2
115,Mc,Moscovium,Moscovi,290,,[Rn] 5f14 6d10 7s2 7p3
116,Lv,Livermorium,Livermori,293,,[Rn] 5f14 6d10 7s2 7p4
117,Ts,Tennessine,Tennessin,294,,[Rn] 5f14 6d10 7s2 7p5
118,Og,Oganesson,Oganeson,294,,[Rn] 5f14 6d10 7s2 7p6
`

const inSet = (list: number[]) => new Set(list)
const ALKALI = inSet([3, 11, 19, 37, 55, 87])
const ALKALINE = inSet([4, 12, 20, 38, 56, 88])
const METALLOID = inSet([5, 14, 32, 33, 51, 52])
const HALOGEN = inSet([9, 17, 35, 53, 85, 117])
const NOBLE = inSet([2, 10, 18, 36, 54, 86, 118])
const NONMETAL = inSet([1, 6, 7, 8, 15, 16, 34])
const POST = inSet([13, 31, 49, 50, 81, 82, 83, 84, 113, 114, 115, 116])

function categoryOf(z: number): Category {
  if (ALKALI.has(z)) return 'alkali'
  if (ALKALINE.has(z)) return 'alkaline'
  if (METALLOID.has(z)) return 'metalloid'
  if (HALOGEN.has(z)) return 'halogen'
  if (NOBLE.has(z)) return 'noble'
  if (NONMETAL.has(z)) return 'nonmetal'
  if (POST.has(z)) return 'post-transition'
  if (z >= 57 && z <= 71) return 'lanthanide'
  if (z >= 89 && z <= 103) return 'actinide'
  return 'transition'
}

/** Suy ra (hàng, cột) trên lưới 18 cột; họ lantan/actini xuống hàng 9/10. */
function positionOf(z: number): [number, number] {
  if (z === 1) return [1, 1]
  if (z === 2) return [1, 18]
  if (z <= 4) return [2, z - 2]
  if (z <= 10) return [2, z + 8]
  if (z <= 12) return [3, z - 10]
  if (z <= 18) return [3, z]
  if (z <= 36) return [4, z - 18]
  if (z <= 54) return [5, z - 36]
  if (z <= 56) return [6, z - 54]
  if (z <= 71) return [9, z - 57 + 3]
  if (z <= 86) return [6, z - 68]
  if (z <= 88) return [7, z - 86]
  if (z <= 103) return [10, z - 89 + 3]
  return [7, z - 100]
}

export const ELEMENTS: Element[] = RAW.trim()
  .split('\n')
  .map((line) => {
    const [z, symbol, name, nameVi, mass, en, config] = line.split(',')
    const zn = Number(z)
    const [row, col] = positionOf(zn)
    return {
      z: zn,
      symbol,
      name,
      nameVi,
      mass: Number(mass),
      en: en === '' ? null : Number(en),
      config,
      category: categoryOf(zn),
      row,
      col,
    }
  })

export const CATEGORY_STYLE: Record<Category, { label: string; cls: string }> = {
  alkali: { label: 'Kim loại kiềm', cls: 'bg-red-200 text-red-900' },
  alkaline: { label: 'Kiềm thổ', cls: 'bg-orange-200 text-orange-900' },
  transition: { label: 'Kim loại chuyển tiếp', cls: 'bg-yellow-200 text-yellow-900' },
  'post-transition': { label: 'Kim loại yếu', cls: 'bg-lime-200 text-lime-900' },
  metalloid: { label: 'Bán kim', cls: 'bg-teal-200 text-teal-900' },
  nonmetal: { label: 'Phi kim', cls: 'bg-emerald-200 text-emerald-900' },
  halogen: { label: 'Halogen', cls: 'bg-cyan-200 text-cyan-900' },
  noble: { label: 'Khí hiếm', cls: 'bg-indigo-200 text-indigo-900' },
  lanthanide: { label: 'Lantan', cls: 'bg-pink-200 text-pink-900' },
  actinide: { label: 'Actini', cls: 'bg-fuchsia-200 text-fuchsia-900' },
}

/** Nguyên tử khối làm tròn theo thói quen sách giáo khoa (Cl = 35,5). */
export function roundedMass(e: Element): number {
  return e.symbol === 'Cl' ? 35.5 : Math.round(e.mass)
}

/** Chuỗi copy/chèn bảng, ví dụ: "Fe (M=56)" */
export function elementLabel(e: Element): string {
  return `${e.symbol} (M=${roundedMass(e)})`
}
