import type { Locale } from "@/lib/locale";

type ClearConfirmationCopy = {
  title: string;
  description: string;
  cancel: string;
  confirm: string;
};

export const clearConfirmationCopy = {
  ja: {
    title: "グラフをクリアしますか？",
    description: "「戻す」で復元できます。",
    cancel: "キャンセル",
    confirm: "すべてクリア",
  },
  en: {
    title: "Clear this graph?",
    description: "You can restore it with Undo.",
    cancel: "Cancel",
    confirm: "Clear all",
  },
  "zh-Hans": {
    title: "要清空此图吗？",
    description: "可通过“撤销”恢复。",
    cancel: "取消",
    confirm: "全部清空",
  },
} satisfies Record<Locale, ClearConfirmationCopy>;
