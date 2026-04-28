import type { LucideIcon } from 'lucide-react';

interface DictionaryPlaceholderViewProps {
  title: string;
  description: string;
  icon: LucideIcon;
}

export function DictionaryPlaceholderView({
  title,
  description,
  icon: Icon,
}: DictionaryPlaceholderViewProps) {
  return (
    <section className="dictionary-page">
      <div className="dictionary-placeholder">
        <div className="dictionary-placeholder__icon">
          <Icon size={34} />
        </div>
        <div className="dictionary-placeholder__title">{title}</div>
        <div className="dictionary-placeholder__description">{description}</div>
      </div>
    </section>
  );
}
