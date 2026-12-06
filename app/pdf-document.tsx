import {
  Document,
  Page,
  StyleSheet,
  Text,
  View,
} from "@react-pdf/renderer";
import type { JSONContent } from "@tiptap/core";
import type { ReactNode } from "react";

const styles = StyleSheet.create({
  page: {
    paddingTop: 54,
    paddingBottom: 54,
    paddingHorizontal: 58,
    color: "#171b32",
    fontFamily: "Helvetica",
    fontSize: 11,
    lineHeight: 1.48,
  },
  paragraph: { marginBottom: 9 },
  heading1: { marginTop: 12, marginBottom: 10, fontSize: 24, fontWeight: "bold" },
  heading2: { marginTop: 10, marginBottom: 8, fontSize: 18, fontWeight: "bold" },
  heading3: { marginTop: 8, marginBottom: 6, fontSize: 14, fontWeight: "bold" },
  quote: {
    marginVertical: 8,
    marginLeft: 12,
    paddingLeft: 10,
    borderLeftWidth: 2,
    borderLeftColor: "#e76d50",
    color: "#5c6070",
  },
  listItem: { flexDirection: "row", marginBottom: 4 },
  listMarker: { width: 20 },
  listContent: { flex: 1 },
  table: { marginVertical: 8 },
  tableRow: { flexDirection: "row" },
  tableCell: {
    flex: 1,
    padding: 5,
    borderWidth: 0.5,
    borderColor: "#b8b8b0",
  },
  tableHeader: { backgroundColor: "#eff0e6" },
});

function renderInline(nodes: JSONContent[] = [], parentKey = "inline"): ReactNode[] {
  return nodes.flatMap<ReactNode>((node, index): ReactNode[] => {
    const key = `${parentKey}-${index}`;
    if (node.type === "text") {
      const marks = new Set(node.marks?.map((mark) => mark.type));
      const textDecoration =
        marks.has("underline") && marks.has("strike")
          ? "underline line-through"
          : marks.has("underline")
            ? "underline"
            : marks.has("strike")
              ? "line-through"
              : "none";
      return [
        <Text
          key={key}
          style={{
            fontWeight: marks.has("bold") ? "bold" : "normal",
            fontStyle: marks.has("italic") ? "italic" : "normal",
            textDecoration,
            backgroundColor: marks.has("highlight") ? "#fff19b" : undefined,
          }}
        >
          {node.text}
        </Text>,
      ];
    }
    if (node.type === "hardBreak") return [<Text key={key}>{"\n"}</Text>];
    return renderInline(node.content, key);
  });
}

function renderListItem(node: JSONContent, key: string, marker: string) {
  return (
    <View key={key} style={styles.listItem}>
      <Text style={styles.listMarker}>{marker}</Text>
      <View style={styles.listContent}>
        {node.content?.map((child, index) => renderBlock(child, `${key}-${index}`))}
      </View>
    </View>
  );
}

function renderBlock(node: JSONContent, key: string): ReactNode {
  const alignment = node.attrs?.textAlign;
  const alignStyle =
    alignment === "center" || alignment === "right" || alignment === "justify"
      ? { textAlign: alignment }
      : undefined;

  switch (node.type) {
    case "heading": {
      const level = Number(node.attrs?.level ?? 1);
      const style =
        level === 1 ? styles.heading1 : level === 2 ? styles.heading2 : styles.heading3;
      return (
        <Text key={key} style={[style, alignStyle]}>
          {renderInline(node.content, key)}
        </Text>
      );
    }
    case "paragraph":
      return (
        <Text key={key} style={[styles.paragraph, alignStyle]}>
          {renderInline(node.content, key)}
        </Text>
      );
    case "blockquote":
      return (
        <View key={key} style={styles.quote}>
          {node.content?.map((child, index) => renderBlock(child, `${key}-${index}`))}
        </View>
      );
    case "bulletList":
      return (
        <View key={key}>
          {node.content?.map((item, index) =>
            renderListItem(item, `${key}-${index}`, "•"),
          )}
        </View>
      );
    case "orderedList":
      return (
        <View key={key}>
          {node.content?.map((item, index) =>
            renderListItem(item, `${key}-${index}`, `${index + 1}.`),
          )}
        </View>
      );
    case "table":
      return (
        <View key={key} style={styles.table}>
          {node.content?.map((row, rowIndex) => (
            <View key={`${key}-row-${rowIndex}`} style={styles.tableRow}>
              {row.content?.map((cell, cellIndex) => (
                <View
                  key={`${key}-cell-${rowIndex}-${cellIndex}`}
                  style={
                    cell.type === "tableHeader"
                      ? [styles.tableCell, styles.tableHeader]
                      : styles.tableCell
                  }
                >
                  {cell.content?.map((child, index) =>
                    renderBlock(child, `${key}-${rowIndex}-${cellIndex}-${index}`),
                  )}
                </View>
              ))}
            </View>
          ))}
        </View>
      );
    case "horizontalRule":
      return (
        <View
          key={key}
          style={{
            marginVertical: 10,
            borderBottomWidth: 1,
            borderColor: "#deded7",
          }}
        />
      );
    default:
      return (
        <View key={key}>
          {node.content?.map((child, index) => renderBlock(child, `${key}-${index}`))}
        </View>
      );
  }
}

export default function PdfDocument({ pages }: { pages: JSONContent[] }) {
  return (
    <Document>
      {pages.map((content, pageIndex) => (
        <Page key={`page-${pageIndex}`} size="A4" style={styles.page}>
          {content.content?.map((node, index) =>
            renderBlock(node, `page-${pageIndex}-block-${index}`),
          )}
        </Page>
      ))}
    </Document>
  );
}
