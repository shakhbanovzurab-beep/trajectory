/** Check if text contains markdown syntax */
export const hasMarkdown = (text: string): boolean =>
  /```|`[^`]+`|\*\*|__|~~|^#{1,6}\s|^\s*[-*+]\s|^\s*\d+\.\s|\[.*\]\(.*\)|^>\s/m.test(text)
