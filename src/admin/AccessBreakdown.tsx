import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';

export function AccessBreakdown({
  totals,
}: {
  totals: { qr_visits: number; nfc_visits: number; other_visits: number };
}) {
  const values = [
    { name: 'QR', value: totals.qr_visits, color: '#5816B5' },
    { name: 'NFC', value: totals.nfc_visits, color: '#118478' },
    { name: 'Other', value: totals.other_visits, color: '#a59ab4' },
  ];
  return (
    <figure className="rounded-2xl border border-violet-100 bg-white p-4">
      <figcaption className="text-sm font-semibold">Customer access methods</figcaption>
      <div className="flex items-center gap-5">
        {values.some((v) => v.value > 0) ? (
          <div className="h-32 w-32">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={values}
                  dataKey="value"
                  nameKey="name"
                  innerRadius="50%"
                  outerRadius="88%"
                  isAnimationActive={false}
                >
                  {values.map((v) => (
                    <Cell key={v.name} fill={v.color} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="py-5 text-sm">No visits in this period.</p>
        )}
        <ul className="space-y-1 text-sm">
          {values.map((v) => (
            <li key={v.name}>
              <span aria-hidden="true" style={{ color: v.color }}>
                ●{' '}
              </span>
              {v.name} · {v.value}
            </li>
          ))}
        </ul>
      </div>
      <p className="text-xs text-slate-600">
        QR and NFC count visits to attributed URLs. Anyone can open or share these links.
      </p>
    </figure>
  );
}
