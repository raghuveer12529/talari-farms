interface Props {
  title: string;
  accent?: string;
  action?: React.ReactNode;
}

export default function PageHeader({ title, accent, action }: Props) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h1 className="font-display text-2xl sm:text-3xl font-bold text-foreground min-w-0">
        {title}
        {accent && <> <span className="gradient-text">{accent}</span></>}
      </h1>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
