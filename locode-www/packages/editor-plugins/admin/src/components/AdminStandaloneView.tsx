import type { LucideIcon } from 'lucide-react';

interface AdminStandaloneCard {
  title: string;
  description: string;
}

interface AdminStandaloneViewProps {
  icon: LucideIcon;
  title: string;
  description: string;
  badge: string;
  cards: AdminStandaloneCard[];
}

export function AdminStandaloneView({
  icon: Icon,
  title,
  description,
  badge,
  cards,
}: AdminStandaloneViewProps) {
  return (
    <div className="admin-view">
      <div className="admin-view__shell admin-standalone">
        <div className="admin-view__eyebrow">Admin Workspace</div>
        <div className="admin-view__header">
          <div className="admin-view__icon">
            <Icon size={26} />
          </div>
          <div>
            <h1>{title}</h1>
            <p>{description}</p>
          </div>
          <span className="admin-view__scope">{badge}</span>
        </div>
        <div className="admin-standalone__notice">
          当前入口为一级活动栏页面，不渲染左侧二级菜单栏。
        </div>
        <div className="admin-standalone__grid">
          {cards.map((card) => (
            <section key={card.title} className="admin-standalone__card">
              <h2>{card.title}</h2>
              <p>{card.description}</p>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
