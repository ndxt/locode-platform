type PlaceholderPageProps = {
  title: string;
};

export default function PlaceholderPage({ title }: PlaceholderPageProps) {
  return <div style={{ padding: 16 }}>{title}（迁移中）</div>;
}