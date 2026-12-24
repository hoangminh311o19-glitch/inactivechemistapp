"""
Bộ phân tích file Template ChemDraw (`.ctp`, `.cdx`, `.cdxml`) 100% offline, 0 thư viện ngoài.
- Hỗ trợ chuẩn định dạng nhị phân CDX (`VjCD0100` header — chuẩn của file `.ctp` và `.cdx` ChemDraw).
- Giải mã đúng cây `OBJ_DOCUMENT (0x8000)` -> từng `OBJ_PAGE (0x8001)` (mỗi trang là 1 mẫu dụng cụ/hình độc lập).
- Hỗ trợ đầy đủ:
  * Đường cong Cubic Bezier `OBJ_CURVE (0x8008)` với `kCDXProp_Curve_Points (0x0A23)` và `kCDXProp_Curve_Type (0x0A2F)` (closed/dashed/filled).
  * Đồ họa `OBJ_GRAPHIC (0x8007)` (Line, Rectangle, Oval), độ dày nét `0x0807`, bảng màu `0x0300`/`0x0301`, thứ tự lớp `ZOrder (0x000A)`.
  * Cấu trúc hóa học `OBJ_NODE (0x8004)`, `OBJ_BOND (0x8005)` (đơn/đôi/ba/nêm đặc/nêm đứt), `OBJ_TEXT (0x8006)` (font Times New Roman).
- Hỗ trợ định dạng XML `.cdxml`.
"""
from __future__ import annotations

import html
import math
import re
import struct
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any

CDX_MAGIC = b"VjCD0100"

# CDX Object Tags
OBJ_DOCUMENT = 0x8000
OBJ_PAGE = 0x8001
OBJ_GROUP = 0x8002
OBJ_FRAGMENT = 0x8003
OBJ_NODE = 0x8004
OBJ_BOND = 0x8005
OBJ_TEXT = 0x8006
OBJ_GRAPHIC = 0x8007
OBJ_CURVE = 0x8008
OBJ_TEMPLATE_GRID = 0x800B

# CDX Property Tags
PROP_NAME = 0x0008
PROP_ZORDER = 0x000A
PROP_2D_POS = 0x0200
PROP_BBOX = 0x0204
PROP_COLOR_TABLE = 0x0300
PROP_FG_COLOR = 0x0301
PROP_NODE_ELEMENT = 0x0402
PROP_BOND_ORDER = 0x0600
PROP_BOND_DISPLAY = 0x0601
PROP_BOND_BEGIN = 0x0604
PROP_BOND_END = 0x0605
PROP_TEXT = 0x0700
PROP_LINE_WIDTH = 0x0807
PROP_GRAPHIC_TYPE = 0x0A00
PROP_CURVE_POINTS_LEGACY = 0x0A08
PROP_CURVE_POINTS = 0x0A23
PROP_CURVE_TYPE = 0x0A2F

ELEMENTS = {
    1: "H", 5: "B", 6: "C", 7: "N", 8: "O", 9: "F",
    11: "Na", 12: "Mg", 13: "Al", 14: "Si", 15: "P", 16: "S", 17: "Cl",
    19: "K", 20: "Ca", 26: "Fe", 29: "Cu", 30: "Zn", 35: "Br", 53: "I",
}


class _CdxObj:
    __slots__ = ("tag", "obj_id", "props", "children")

    def __init__(self, tag: int, obj_id: int) -> None:
        self.tag = tag
        self.obj_id = obj_id
        self.props: dict[int, bytes] = {}
        self.children: list[_CdxObj] = []


def _parse_cdx_binary(data: bytes) -> _CdxObj:
    if len(data) < 22 or data[:8] != CDX_MAGIC:
        raise ValueError("File không phải định dạng nhị phân ChemDraw CDX/CTP hợp lệ (thiếu header VjCD0100).")
    pos = 22
    root = _CdxObj(0, 0)
    stack: list[_CdxObj] = [root]
    n = len(data)

    while pos + 2 <= n:
        tag = struct.unpack_from("<H", data, pos)[0]
        pos += 2
        if tag == 0x0000:
            if len(stack) > 1:
                stack.pop()
            continue
        if tag >= 0x8000:
            if pos + 4 > n:
                break
            obj_id = struct.unpack_from("<I", data, pos)[0]
            pos += 4
            obj = _CdxObj(tag, obj_id)
            stack[-1].children.append(obj)
            stack.append(obj)
        else:
            if pos + 2 > n:
                break
            length = struct.unpack_from("<H", data, pos)[0]
            pos += 2
            if length == 0xFFFF:
                if pos + 4 > n:
                    break
                length = struct.unpack_from("<I", data, pos)[0]
                pos += 4
            if pos + length > n:
                break
            stack[-1].props[tag] = data[pos : pos + length]
            pos += length
    return root


def _decode_cdx_string(raw: bytes) -> str:
    if len(raw) < 2:
        return ""
    runs = struct.unpack_from("<H", raw, 0)[0]
    offset = 2 + runs * 10
    if offset > len(raw):
        offset = 0
    return raw[offset:].decode("utf-8", errors="ignore").strip("\x00").strip()


def _decode_2d_pos(raw: bytes) -> tuple[float, float] | None:
    if len(raw) < 8:
        return None
    y_fixed, x_fixed = struct.unpack_from("<ii", raw, 0)
    return x_fixed / 65536.0, y_fixed / 65536.0


def _decode_bbox(raw: bytes) -> tuple[float, float, float, float] | None:
    if len(raw) < 16:
        return None
    top, left, bottom, right = struct.unpack_from("<iiii", raw, 0)
    return left / 65536.0, top / 65536.0, right / 65536.0, bottom / 65536.0


def _decode_color_table(doc: _CdxObj) -> list[str]:
    raw = doc.props.get(PROP_COLOR_TABLE)
    if not raw or len(raw) < 2:
        return ["#ffffff", "#000000"]
    cnt = struct.unpack_from("<H", raw, 0)[0]
    colors: list[str] = []
    for i in range(cnt):
        off = 2 + i * 6
        if off + 6 > len(raw):
            break
        r, g, b = struct.unpack_from("<HHH", raw, off)
        colors.append(f"#{r >> 8:02x}{g >> 8:02x}{b >> 8:02x}")
    return colors or ["#ffffff", "#000000"]


def _resolve_color(props: dict[int, bytes], palette: list[str], default: str = "#1e293b") -> str:
    raw = props.get(PROP_FG_COLOR)
    if not raw or len(raw) < 2:
        return default
    idx = struct.unpack_from("<H", raw, 0)[0]
    # CDX color index: 0/1 = transparent/default, 2 = bg (palette[0]), 3 = fg (palette[1]), 4+ = palette[idx-2]
    if idx <= 1:
        return default
    p_idx = idx - 2
    if 0 <= p_idx < len(palette):
        return palette[p_idx]
    return default


def _resolve_line_width(props: dict[int, bytes], default_pt: float = 0.8) -> float:
    raw = props.get(PROP_LINE_WIDTH)
    if not raw or len(raw) < 4:
        return default_pt
    val = struct.unpack_from("<i", raw, 0)[0] / 65536.0
    return val if 0.05 <= val <= 12.0 else default_pt


def _resolve_zorder(props: dict[int, bytes]) -> int:
    raw = props.get(PROP_ZORDER)
    if not raw or len(raw) < 2:
        return 0
    return struct.unpack_from("<H", raw, 0)[0]


def _bezier_path_d(pts: list[tuple[float, float]], closed: bool, tx: Any, ty: Any) -> str:
    """
    Chuyển danh sách điểm Cubic Bezier của ChemDraw (`kCDXProp_Curve_Points`, 0x0A23) sang chuỗi SVG `d`.
    Trong CDX, mỗi node gồm 3 điểm `(in_ctrl, anchor, out_ctrl)` nên tổng số điểm thường là `3 * m`.
    """
    n = len(pts)
    if n < 2:
        return ""
    if n >= 6 and n % 3 == 0:
        m = n // 3
        segs = [f"M {tx(pts[1][0]):.2f} {ty(pts[1][1]):.2f}"]
        for i in range(m - 1):
            c1 = pts[3 * i + 2]
            c2 = pts[3 * (i + 1)]
            p2 = pts[3 * (i + 1) + 1]
            segs.append(f"C {tx(c1[0]):.2f} {ty(c1[1]):.2f}, {tx(c2[0]):.2f} {ty(c2[1]):.2f}, {tx(p2[0]):.2f} {ty(p2[1]):.2f}")
        if closed and m >= 2:
            c1 = pts[3 * (m - 1) + 2]
            c2 = pts[0]
            p0 = pts[1]
            segs.append(f"C {tx(c1[0]):.2f} {ty(c1[1]):.2f}, {tx(c2[0]):.2f} {ty(c2[1]):.2f}, {tx(p0[0]):.2f} {ty(p0[1]):.2f} Z")
        return " ".join(segs)

    # Fallback polyline nếu số điểm không theo bội 3
    segs = [f"M {tx(pts[0][0]):.2f} {ty(pts[0][1]):.2f}"] + [
        f"L {tx(px):.2f} {ty(py):.2f}" for px, py in pts[1:]
    ]
    if closed:
        segs.append("Z")
    return " ".join(segs)


def _render_scene_svg(
    nodes: dict[int, tuple[float, float, str]],
    bonds: list[tuple[int, int, int, int]],
    texts: list[tuple[float, float, str]],
    graphics: list[tuple[int, int, tuple[float, float, float, float], float, str]],
    curves: list[tuple[int, list[tuple[float, float]], int, float, str]],
) -> tuple[str, int, int] | None:
    xs: list[float] = []
    ys: list[float] = []

    for x, y, _ in nodes.values():
        xs.append(x)
        ys.append(y)
    for x, y, _ in texts:
        xs.append(x)
        ys.append(y)
    for _z, _gt, (x1, y1, x2, y2), _lw, _col in graphics:
        xs.extend((x1, x2))
        ys.extend((y1, y2))
    for _z, pts, _ct, _lw, _col in curves:
        for px, py in pts:
            xs.append(px)
            ys.append(py)

    if not xs or not ys:
        return None

    min_x, max_x = min(xs), max(xs)
    min_y, max_y = min(ys), max(ys)
    raw_w = max(8.0, max_x - min_x)
    raw_h = max(8.0, max_y - min_y)

    # Scale gọn về cạnh lớn nhất ~200px để hiển thị sắc nét trên Excalidraw & thumbnail
    scale = min(2.8, max(0.75, 200.0 / max(raw_w, raw_h)))
    pad = 12.0
    out_w = max(48, round(raw_w * scale + pad * 2))
    out_h = max(48, round(raw_h * scale + pad * 2))

    def tx(v: float) -> float:
        return (v - min_x) * scale + pad

    def ty(v: float) -> float:
        return (v - min_y) * scale + pad

    # Sắp xếp graphics + curves theo đúng Z-Order của ChemDraw
    z_items: list[tuple[int, str]] = []

    for z, pts, ctype, lw_pt, col in curves:
        if len(pts) < 2:
            continue
        closed = bool(ctype & 0x0001)
        dashed = bool(ctype & 0x0002)
        filled = bool(ctype & 0x0008)
        d = _bezier_path_d(pts, closed, tx, ty)
        sw = max(0.75, min(3.2, lw_pt * scale))
        fill_attr = col if filled else "none"
        dash_attr = ' stroke-dasharray="4 3"' if dashed else ""
        z_items.append(
            (
                z,
                f'<path d="{d}" fill="{fill_attr}" stroke="{col}" stroke-width="{sw:.2f}" stroke-linecap="round" stroke-linejoin="round"{dash_attr}/>',
            )
        )

    for z, gtype, (x1, y1, x2, y2), lw_pt, col in graphics:
        sx1, sy1, sx2, sy2 = tx(x1), ty(y1), tx(x2), ty(y2)
        sw = max(0.75, min(3.2, lw_pt * scale))
        if gtype == 1:  # Line (exact endpoints x1,y1 -> x2,y2)
            z_items.append(
                (z, f'<line x1="{sx1:.2f}" y1="{sy1:.2f}" x2="{sx2:.2f}" y2="{sy2:.2f}" stroke="{col}" stroke-width="{sw:.2f}" stroke-linecap="round"/>')
            )
        elif gtype in (3, 7):  # Rectangle / Frame
            rx, ry = min(sx1, sx2), min(sy1, sy2)
            rw, rh = abs(sx2 - sx1), abs(sy2 - sy1)
            z_items.append(
                (z, f'<rect x="{rx:.2f}" y="{ry:.2f}" width="{rw:.2f}" height="{rh:.2f}" fill="none" stroke="{col}" stroke-width="{sw:.2f}"/>')
            )
        elif gtype == 4:  # Oval
            cx, cy = (sx1 + sx2) / 2, (sy1 + sy2) / 2
            rx, ry = abs(sx2 - sx1) / 2, abs(sy2 - sy1) / 2
            z_items.append(
                (z, f'<ellipse cx="{cx:.2f}" cy="{cy:.2f}" rx="{rx:.2f}" ry="{ry:.2f}" fill="none" stroke="{col}" stroke-width="{sw:.2f}"/>')
            )
        else:
            z_items.append(
                (z, f'<line x1="{sx1:.2f}" y1="{sy1:.2f}" x2="{sx2:.2f}" y2="{sy2:.2f}" stroke="{col}" stroke-width="{sw:.2f}" stroke-linecap="round"/>')
            )

    z_items.sort(key=lambda item: item[0])
    parts: list[str] = [s for _z, s in z_items]

    # Bonds (cho các template cấu trúc hóa học như Rings, Aromatics, Amino Acids)
    for b_id, e_id, order, disp in bonds:
        if b_id not in nodes or e_id not in nodes:
            continue
        x1, y1, _ = nodes[b_id]
        x2, y2, _ = nodes[e_id]
        sx1, sy1, sx2, sy2 = tx(x1), ty(y1), tx(x2), ty(y2)
        dx, dy = sx2 - sx1, sy2 - sy1
        dist = math.hypot(dx, dy) or 1.0
        nx, ny = -dy / dist, dx / dist

        if disp == 6:
            hw = 3.2
            pts_s = f"{sx1:.1f},{sy1:.1f} {sx2 + nx * hw:.1f},{sy2 + ny * hw:.1f} {sx2 - nx * hw:.1f},{sy2 - ny * hw:.1f}"
            parts.append(f'<polygon points="{pts_s}" fill="#1e293b"/>')
        elif disp == 3:
            for k in range(1, 6):
                t = k / 5.0
                cx, cy = sx1 + dx * t, sy1 + dy * t
                hw = 3.0 * t
                parts.append(
                    f'<line x1="{cx - nx * hw:.1f}" y1="{cy - ny * hw:.1f}" x2="{cx + nx * hw:.1f}" y2="{cy + ny * hw:.1f}" stroke="#1e293b" stroke-width="1.2"/>'
                )
        elif order == 2:
            off = 2.4
            parts.append(f'<line x1="{sx1 + nx * off:.1f}" y1="{sy1 + ny * off:.1f}" x2="{sx2 + nx * off:.1f}" y2="{sy2 + ny * off:.1f}" stroke="#1e293b" stroke-width="1.6" stroke-linecap="round"/>')
            parts.append(f'<line x1="{sx1 - nx * off:.1f}" y1="{sy1 - ny * off:.1f}" x2="{sx2 - nx * off:.1f}" y2="{sy2 - ny * off:.1f}" stroke="#1e293b" stroke-width="1.6" stroke-linecap="round"/>')
        elif order == 4:
            off = 3.2
            parts.append(f'<line x1="{sx1:.1f}" y1="{sy1:.1f}" x2="{sx2:.1f}" y2="{sy2:.1f}" stroke="#1e293b" stroke-width="1.6" stroke-linecap="round"/>')
            parts.append(f'<line x1="{sx1 + nx * off:.1f}" y1="{sy1 + ny * off:.1f}" x2="{sx2 + nx * off:.1f}" y2="{sy2 + ny * off:.1f}" stroke="#1e293b" stroke-width="1.5" stroke-linecap="round"/>')
            parts.append(f'<line x1="{sx1 - nx * off:.1f}" y1="{sy1 - ny * off:.1f}" x2="{sx2 - nx * off:.1f}" y2="{sy2 - ny * off:.1f}" stroke="#1e293b" stroke-width="1.5" stroke-linecap="round"/>')
        else:
            parts.append(f'<line x1="{sx1:.1f}" y1="{sy1:.1f}" x2="{sx2:.1f}" y2="{sy2:.1f}" stroke="#1e293b" stroke-width="1.7" stroke-linecap="round"/>')

    for x, y, lbl in nodes.values():
        if not lbl or lbl == "C":
            continue
        sx, sy = tx(x), ty(y)
        esc = html.escape(lbl)
        parts.append(f'<circle cx="{sx:.1f}" cy="{sy:.1f}" r="7" fill="#ffffff"/>')
        parts.append(
            f'<text x="{sx:.1f}" y="{sy + 4.5:.1f}" text-anchor="middle" font-family="Times New Roman, Times, serif" font-size="13" fill="#1e293b">{esc}</text>'
        )

    for x, y, txt in texts:
        if not txt:
            continue
        sx, sy = tx(x), ty(y)
        esc = html.escape(txt)
        parts.append(
            f'<text x="{sx:.1f}" y="{sy + 4.5:.1f}" text-anchor="middle" font-family="Times New Roman, Times, serif" font-size="13" fill="#1e293b">{esc}</text>'
        )

    svg = f'<svg xmlns="http://www.w3.org/2000/svg" width="{out_w}" height="{out_h}" viewBox="0 0 {out_w} {out_h}">{"".join(parts)}</svg>'
    return svg, out_w, out_h


def _collect_cdx_container(container: _CdxObj, palette: list[str]) -> tuple[
    dict[int, tuple[float, float, str]],
    list[tuple[int, int, int, int]],
    list[tuple[float, float, str]],
    list[tuple[int, int, tuple[float, float, float, float], float, str]],
    list[tuple[int, list[tuple[float, float]], int, float, str]],
]:
    nodes: dict[int, tuple[float, float, str]] = {}
    bonds: list[tuple[int, int, int, int]] = []
    texts: list[tuple[float, float, str]] = []
    graphics: list[tuple[int, int, tuple[float, float, float, float], float, str]] = []
    curves: list[tuple[int, list[tuple[float, float]], int, float, str]] = []

    def walk(obj: _CdxObj, in_node: bool = False) -> None:
        if obj.tag == OBJ_NODE:
            pos = _decode_2d_pos(obj.props[PROP_2D_POS]) if PROP_2D_POS in obj.props else None
            if pos:
                lbl = ""
                if PROP_NODE_ELEMENT in obj.props and len(obj.props[PROP_NODE_ELEMENT]) >= 2:
                    z = struct.unpack_from("<H", obj.props[PROP_NODE_ELEMENT], 0)[0]
                    lbl = ELEMENTS.get(z, "")
                for ch in obj.children:
                    if ch.tag == OBJ_TEXT and PROP_TEXT in ch.props:
                        t = _decode_cdx_string(ch.props[PROP_TEXT])
                        if t:
                            lbl = t
                nodes[obj.obj_id] = (pos[0], pos[1], lbl)
            for ch in obj.children:
                walk(ch, in_node=True)
            return

        if obj.tag == OBJ_BOND:
            if PROP_BOND_BEGIN in obj.props and PROP_BOND_END in obj.props:
                b_id = struct.unpack_from("<I", obj.props[PROP_BOND_BEGIN], 0)[0]
                e_id = struct.unpack_from("<I", obj.props[PROP_BOND_END], 0)[0]
                order = struct.unpack_from("<H", obj.props[PROP_BOND_ORDER], 0)[0] if PROP_BOND_ORDER in obj.props and len(obj.props[PROP_BOND_ORDER]) >= 2 else 1
                disp = struct.unpack_from("<H", obj.props[PROP_BOND_DISPLAY], 0)[0] if PROP_BOND_DISPLAY in obj.props and len(obj.props[PROP_BOND_DISPLAY]) >= 2 else 0
                bonds.append((b_id, e_id, order, disp))
        elif obj.tag == OBJ_TEXT and not in_node:
            if PROP_2D_POS in obj.props and PROP_TEXT in obj.props:
                pos = _decode_2d_pos(obj.props[PROP_2D_POS])
                t = _decode_cdx_string(obj.props[PROP_TEXT])
                if pos and t:
                    texts.append((pos[0], pos[1], t))
        elif obj.tag == OBJ_GRAPHIC:
            if PROP_BBOX in obj.props:
                bb = _decode_bbox(obj.props[PROP_BBOX])
                gtype = struct.unpack_from("<H", obj.props[PROP_GRAPHIC_TYPE], 0)[0] if PROP_GRAPHIC_TYPE in obj.props and len(obj.props[PROP_GRAPHIC_TYPE]) >= 2 else 1
                if bb:
                    graphics.append((_resolve_zorder(obj.props), gtype, bb, _resolve_line_width(obj.props), _resolve_color(obj.props, palette)))
        elif obj.tag == OBJ_CURVE:
            raw_pts = obj.props.get(PROP_CURVE_POINTS) or obj.props.get(PROP_CURVE_POINTS_LEGACY)
            if raw_pts and len(raw_pts) >= 10:
                cnt = struct.unpack_from("<H", raw_pts, 0)[0]
                pts: list[tuple[float, float]] = []
                for i in range(cnt):
                    off = 2 + i * 8
                    if off + 8 <= len(raw_pts):
                        yv, xv = struct.unpack_from("<ii", raw_pts, off)
                        pts.append((xv / 65536.0, yv / 65536.0))
                if len(pts) >= 2:
                    ctype = struct.unpack_from("<H", obj.props[PROP_CURVE_TYPE], 0)[0] if PROP_CURVE_TYPE in obj.props and len(obj.props[PROP_CURVE_TYPE]) >= 2 else 0
                    curves.append((_resolve_zorder(obj.props), pts, ctype, _resolve_line_width(obj.props), _resolve_color(obj.props, palette)))

        for ch in obj.children:
            walk(ch, in_node=in_node)

    walk(container)
    return nodes, bonds, texts, graphics, curves


def _parse_cdxml_to_svgs(xml_text: str, stem: str) -> list[tuple[str, str, int, int]]:
    root = ET.fromstring(xml_text)
    pages = root.findall(".//page") or [root]
    out: list[tuple[str, str, int, int]] = []

    for idx, pg in enumerate(pages, start=1):
        nodes: dict[int, tuple[float, float, str]] = {}
        bonds: list[tuple[int, int, int, int]] = []
        texts: list[tuple[float, float, str]] = []
        graphics: list[tuple[int, int, tuple[float, float, float, float], float, str]] = []

        for n in pg.findall(".//n"):
            nid = int(n.attrib.get("id", "0"))
            p_attr = n.attrib.get("p", "")
            if not p_attr:
                continue
            parts = p_attr.split()
            if len(parts) >= 2:
                x, y = float(parts[0]), float(parts[1])
                z = int(n.attrib.get("Element", "6"))
                lbl = ELEMENTS.get(z, "")
                t_el = n.find(".//s")
                if t_el is not None and (t_el.text or "").strip():
                    lbl = (t_el.text or "").strip()
                nodes[nid] = (x, y, lbl)

        for b in pg.findall(".//b"):
            b_id = int(b.attrib.get("B", "0"))
            e_id = int(b.attrib.get("E", "0"))
            ord_s = b.attrib.get("Order", "1")
            order = 4 if ord_s == "3" else (2 if ord_s == "2" else 1)
            disp_s = b.attrib.get("Display", "")
            disp = 6 if "Wedge" in disp_s else (3 if "Hash" in disp_s else 0)
            bonds.append((b_id, e_id, order, disp))

        for g in pg.findall(".//graphic"):
            bb = g.attrib.get("BoundingBox", "").split()
            if len(bb) >= 4:
                gt_s = g.attrib.get("GraphicType", "Line")
                gt = 4 if gt_s == "Oval" else (3 if gt_s == "Rectangle" else 1)
                graphics.append((0, gt, (float(bb[0]), float(bb[1]), float(bb[2]), float(bb[3])), 1.0, "#1e293b"))

        rendered = _render_scene_svg(nodes, bonds, texts, graphics, [])
        if rendered:
            svg, w, h = rendered
            name = pg.attrib.get("Name") or (stem if len(pages) == 1 else f"{stem} #{idx}")
            out.append((name, svg, w, h))
    return out


def parse_ctp_file(input_path: str | Path, out_dir: str | Path) -> list[dict[str, Any]]:
    """
    Đọc file `.ctp` / `.cdx` / `.cdxml` và xuất từng template thành 1 file `.svg` độc lập trong `out_dir`,
    tự động gắn `category` theo đúng tên file gốc (vd: `Clipware, part 2`, `Glassware`, `Rings`).
    """
    src = Path(input_path)
    dest = Path(out_dir)
    dest.mkdir(parents=True, exist_ok=True)
    raw = src.read_bytes()
    stem = src.stem

    svgs: list[tuple[str, str, int, int]] = []

    if src.suffix.lower() == ".cdxml" or raw.lstrip().startswith(b"<"):
        svgs = _parse_cdxml_to_svgs(raw.decode("utf-8", errors="ignore"), stem)
    else:
        root = _parse_cdx_binary(raw)
        # QUAN TRỌNG: Trong file CDX/CTP chuẩn ChemDraw, OBJ_DOCUMENT (0x8000) là con của root,
        # còn tất cả các template OBJ_PAGE (0x8001) nằm bên trong OBJ_DOCUMENT!
        doc = next((c for c in root.children if c.tag == OBJ_DOCUMENT), root)
        palette = _decode_color_table(doc)
        pages = [c for c in doc.children if c.tag == OBJ_PAGE]
        if not pages:
            pages = [doc]

        if len(pages) >= 2:
            # File .ctp nhiều trang (như Clipware, part 2.ctp có 48 OBJ_PAGE): MỖI OBJ_PAGE là 1 dụng cụ hoàn chỉnh!
            for p_idx, pg in enumerate(pages, start=1):
                nodes, bonds, texts, graphics, curves = _collect_cdx_container(pg, palette)
                rendered = _render_scene_svg(nodes, bonds, texts, graphics, curves)
                if not rendered:
                    continue
                svg, w, h = rendered
                raw_name = _decode_cdx_string(pg.props[PROP_NAME]) if PROP_NAME in pg.props else ""
                if not raw_name:
                    raw_name = f"{stem} #{p_idx}"
                svgs.append((raw_name, svg, w, h))
        else:
            # File .cdx / .ctp 1 trang: nếu chứa nhiều OBJ_GROUP / OBJ_FRAGMENT độc lập thì tách riêng
            pg = pages[0]
            group_like = [c for c in pg.children if c.tag in (OBJ_GROUP, OBJ_FRAGMENT)]
            containers = group_like if len(group_like) >= 2 else [pg]
            for c_idx, cont in enumerate(containers, start=1):
                nodes, bonds, texts, graphics, curves = _collect_cdx_container(cont, palette)
                rendered = _render_scene_svg(nodes, bonds, texts, graphics, curves)
                if not rendered:
                    continue
                svg, w, h = rendered
                raw_name = _decode_cdx_string(cont.props[PROP_NAME]) if PROP_NAME in cont.props else ""
                if not raw_name:
                    raw_name = stem if len(containers) == 1 else f"{stem} #{c_idx}"
                svgs.append((raw_name, svg, w, h))

    if not svgs:
        raise ValueError(f"Không tìm thấy hình vẽ/template hợp lệ nào trong file {src.name}.")

    results: list[dict[str, Any]] = []
    for idx, (name, svg_str, w, h) in enumerate(svgs, start=1):
        safe_slug = re.sub(r"[^a-zA-Z0-9_\-]+", "_", name).strip("_") or f"tpl_{idx}"
        out_file = dest / f"{safe_slug}_{idx}.svg"
        out_file.write_text(svg_str, encoding="utf-8")
        results.append(
            {
                "name": name,
                "category": stem,
                "filePath": str(out_file),
                "width": w,
                "height": h,
            }
        )
    return results
