"""Gera um PDF por área a partir dos tutoriais em markdown (só a parte pública)."""
import re
import sys
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import cm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (BaseDocTemplate, Frame, KeepTogether, ListFlowable, ListItem,
                                PageBreak, PageTemplate, Paragraph, Spacer, Table, TableStyle)
from reportlab.platypus.tableofcontents import TableOfContents

F = "/usr/share/fonts/truetype/dejavu/"
pdfmetrics.registerFont(TTFont("Sans", F + "DejaVuSans.ttf"))
pdfmetrics.registerFont(TTFont("Sans-B", F + "DejaVuSans-Bold.ttf"))
pdfmetrics.registerFont(TTFont("Sans-I", F + "DejaVuSans.ttf"))
pdfmetrics.registerFont(TTFont("Sans-BI", F + "DejaVuSans-Bold.ttf"))
pdfmetrics.registerFont(TTFont("Mono", F + "DejaVuSansMono.ttf"))
from reportlab.pdfbase.pdfmetrics import registerFontFamily
registerFontFamily("Sans", normal="Sans", bold="Sans-B", italic="Sans-I", boldItalic="Sans-BI")

COR = colors.HexColor("#1F3A5F")
DESTAQUE = colors.HexColor("#E8762B")
CINZA = colors.HexColor("#5B6573")

base = ParagraphStyle("base", fontName="Sans", fontSize=10, leading=14.5, spaceAfter=5, textColor=colors.HexColor("#1D232B"))
h1 = ParagraphStyle("h1", parent=base, fontName="Sans-B", fontSize=20, leading=25, textColor=COR, spaceAfter=10)
h2 = ParagraphStyle("h2", parent=base, keepWithNext=1, fontName="Sans-B", fontSize=13.5, leading=18, textColor=COR, spaceBefore=14, spaceAfter=6)
rotulo = ParagraphStyle("rotulo", parent=base, spaceAfter=2)
aviso = ParagraphStyle("aviso", parent=base, spaceAfter=0)
item = ParagraphStyle("item", parent=base, spaceAfter=2)
capa_t = ParagraphStyle("capa_t", parent=base, fontName="Sans-B", fontSize=34, leading=40, textColor=COR, alignment=TA_CENTER)
capa_s = ParagraphStyle("capa_s", parent=base, fontSize=15, leading=20, textColor=CINZA, alignment=TA_CENTER)
capa_a = ParagraphStyle("capa_a", parent=base, fontName="Sans-B", fontSize=22, leading=28, textColor=DESTAQUE, alignment=TA_CENTER)
toc1 = ParagraphStyle("toc1", parent=base, fontSize=10, leading=14, leftIndent=0, spaceAfter=1)


def inline(t):
    t = t.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    t = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", t)
    t = re.sub(r"(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])", r"<i>\1</i>", t)
    t = re.sub(r"`([^`]+)`", r'<font name="Mono" size="9">\1</font>', t)
    return t


def caixa_aviso(texto):
    p = Paragraph(inline(texto), aviso)
    t = Table([[p]], colWidths=[16.4 * cm])
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#FFF4EA")),
        ("LINEBEFORE", (0, 0), (0, -1), 3, DESTAQUE),
        ("LEFTPADDING", (0, 0), (-1, -1), 8), ("RIGHTPADDING", (0, 0), (-1, -1), 8),
        ("TOPPADDING", (0, 0), (-1, -1), 6), ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
    ]))
    return [Spacer(1, 3), t, Spacer(1, 6)]


class Doc(BaseDocTemplate):
    def __init__(self, path, area):
        super().__init__(path, pagesize=A4, leftMargin=2.3 * cm, rightMargin=2.3 * cm,
                         topMargin=2.2 * cm, bottomMargin=2 * cm, title=f"Kora PDV, {area}",
                         author="Kora", subject="Guia de uso do Kora PDV")
        self.area = area
        frame = Frame(self.leftMargin, self.bottomMargin, self.width, self.height, id="f")
        self.addPageTemplates([
            PageTemplate("capa", [frame], onPage=lambda c, d: None),
            PageTemplate("normal", [frame], onPage=self.rodape),
        ])

    def rodape(self, c, d):
        c.saveState()
        c.setFont("Sans", 8)
        c.setFillColor(CINZA)
        c.drawString(self.leftMargin, A4[1] - 1.3 * cm, f"Kora PDV  |  {self.area}")
        c.drawRightString(A4[0] - self.rightMargin, 1.1 * cm, f"página {d.page}")
        c.setStrokeColor(colors.HexColor("#D9DEE5"))
        c.line(self.leftMargin, A4[1] - 1.45 * cm, A4[0] - self.rightMargin, A4[1] - 1.45 * cm)
        c.restoreState()

    def afterFlowable(self, f):
        if isinstance(f, Paragraph) and f.style.name == "h2":
            self.notify("TOCEntry", (0, f.getPlainText(), self.page))


def construir(md_path, pdf_path, data_txt):
    linhas = Path(md_path).read_text(encoding="utf-8").splitlines()
    area = linhas[0].lstrip("# ").strip()
    story = [Spacer(1, 6 * cm), Paragraph("Kora PDV", capa_t), Spacer(1, 0.4 * cm),
             Paragraph("Guia de uso", capa_s), Spacer(1, 1.6 * cm), Paragraph(inline(area), capa_a),
             Spacer(1, 6 * cm), Paragraph(data_txt, capa_s)]
    from reportlab.platypus import NextPageTemplate
    story += [NextPageTemplate("normal"), PageBreak()]
    toc = TableOfContents()
    toc.levelStyles = [toc1]
    toc.dotsMinLevel = 0
    story += [Paragraph("Neste guia", h1), toc, PageBreak()]

    i = 1
    lista = None  # (tipo, itens)
    par = []

    def fechar_par():
        nonlocal par
        if par:
            texto = " ".join(s.strip() for s in par)
            if re.match(r"^(\*\*)?Atenção:", texto):
                story.extend(caixa_aviso(texto))
            else:
                story.append(Paragraph(inline(texto), base))
            par = []

    def fechar_lista():
        nonlocal lista
        if lista:
            tipo, itens = lista
            fl = []
            for txt, subs in itens:
                conteudo = [Paragraph(inline(txt), item)]
                if subs:
                    conteudo.append(ListFlowable([ListItem(Paragraph(inline(s), item), leftIndent=12) for s in subs],
                                                 bulletType="bullet", start="•", leftIndent=14, bulletFontName="Sans"))
                fl.append(ListItem(conteudo, leftIndent=18))
            if tipo == "num":
                story.append(ListFlowable(fl, bulletType="1", leftIndent=18, bulletFontName="Sans-B",
                                          bulletColor=COR, bulletFontSize=10))
            else:
                story.append(ListFlowable(fl, bulletType="bullet", start="•", leftIndent=14,
                                          bulletFontName="Sans", bulletColor=COR))
            story.append(Spacer(1, 4))
            lista = None

    while i < len(linhas):
        l = linhas[i]
        i += 1
        if l.startswith("## "):
            fechar_par(); fechar_lista()
            story.append(Paragraph(inline(l[3:].strip()), h2))
            continue
        if l.startswith("# "):
            fechar_par(); fechar_lista()
            story.append(Paragraph(inline(l[2:].strip()), h1))
            continue
        m_num = re.match(r"^(\d+)\.\s+(.*)", l)
        m_bul = re.match(r"^[-*]\s+(.*)", l)
        m_sub = re.match(r"^\s{2,}[-*]\s+(.*)", l) or re.match(r"^\s{2,}\d+\.\s+(.*)", l)
        if m_sub and lista:
            lista[1][-1][1].append(m_sub.group(1))
            continue
        if m_num or m_bul:
            fechar_par()
            tipo = "num" if m_num else "bul"
            if lista and lista[0] != tipo:
                fechar_lista()
            if not lista:
                lista = (tipo, [])
            lista[1].append([(m_num.group(2) if m_num else m_bul.group(1)), []])
            continue
        if not l.strip():
            fechar_par()
            # lista continua se a próxima linha não vazia ainda é item
            continue
        if lista and l.startswith("   ") and not m_sub:
            lista[1][-1][0] += " " + l.strip()
            continue
        fechar_lista()
        # rótulos em linhas seguidas ("**Quem usa:**") viram parágrafos separados
        if re.match(r"^(\*\*[^*]+:\*\*|Atenção:)", l.strip()):
            fechar_par()
        par.append(l)
    fechar_par(); fechar_lista()

    doc = Doc(str(pdf_path), area)
    doc.multiBuild(story)
    return area


if __name__ == "__main__":
    origem, destino, data_txt = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3]
    destino.mkdir(parents=True, exist_ok=True)
    for md in sorted(origem.glob("[0-9]*.md")):
        nome = md.stem
        area = construir(md, destino / f"{nome}.pdf", data_txt)
        print(nome, area)
