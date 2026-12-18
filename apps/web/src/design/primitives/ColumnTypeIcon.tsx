import {
  Calendar,
  CheckSquare,
  CircleDot,
  FileText,
  Hash,
  Link2,
  Tags,
  Type,
} from 'lucide-react';
import type { NotionColumnType } from './notionDatabaseTypes';

export function ColumnTypeIcon({ type }: { type: NotionColumnType }) {
  const iconProps = {
    className: 'w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0',
  };
  switch (type) {
    case 'title':
      return <Type {...iconProps} />;
    case 'select':
      return <CircleDot {...iconProps} />;
    case 'multi_select':
      return <Tags {...iconProps} />;
    case 'date':
      return <Calendar {...iconProps} />;
    case 'url':
      return <Link2 {...iconProps} />;
    case 'number':
      return <Hash {...iconProps} />;
    case 'checkbox':
      return <CheckSquare {...iconProps} />;
    default:
      return <FileText {...iconProps} />;
  }
}
