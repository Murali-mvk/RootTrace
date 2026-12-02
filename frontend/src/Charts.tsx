import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from 'recharts'

const activityData = [
  { day: 'Mon', created: 12, resolved: 8 }, { day: 'Tue', created: 18, resolved: 12 },
  { day: 'Wed', created: 14, resolved: 10 }, { day: 'Thu', created: 22, resolved: 17 },
  { day: 'Fri', created: 17, resolved: 14 }, { day: 'Sat', created: 9, resolved: 8 },
  { day: 'Sun', created: 13, resolved: 11 },
]

type Category = { name: string; value: number }

export function ActivityChart() {
  return <ResponsiveContainer width="100%" height="100%"><AreaChart data={activityData} margin={{ left: -18, right: 6, top: 8, bottom: 0 }}>
    <defs><linearGradient id="createdFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--accent)" stopOpacity={0.19} /><stop offset="100%" stopColor="var(--accent)" stopOpacity={0} /></linearGradient><linearGradient id="resolvedFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--green)" stopOpacity={0.15} /><stop offset="100%" stopColor="var(--green)" stopOpacity={0} /></linearGradient></defs>
    <CartesianGrid vertical={false} stroke="var(--chart-grid)" strokeDasharray="4 5" /><XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 11 }} dy={8} /><YAxis axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 11 }} />
    <Tooltip contentStyle={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, boxShadow: 'var(--shadow-soft)' }} /><Area type="monotone" dataKey="created" name="Created" stroke="var(--accent)" strokeWidth={2.5} fill="url(#createdFill)" activeDot={{ r: 5, strokeWidth: 0 }} /><Area type="monotone" dataKey="resolved" name="Resolved" stroke="var(--green)" strokeWidth={2.5} fill="url(#resolvedFill)" activeDot={{ r: 5, strokeWidth: 0 }} />
  </AreaChart></ResponsiveContainer>
}

export function CategoryChart({ data, colors, onSelect }: { data: Category[]; colors: string[]; onSelect: (category: string) => void }) {
  return <ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={data} dataKey="value" nameKey="name" innerRadius={66} outerRadius={88} paddingAngle={4} stroke="none" onClick={(slice) => slice?.name && onSelect(String(slice.name))}>
    {data.map((item, index) => <Cell key={item.name} fill={colors[index % colors.length]} className="pie-slice" />)}
  </Pie><Tooltip contentStyle={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12 }} /></PieChart></ResponsiveContainer>
}

export function ReportsBarChart() {
  return <ResponsiveContainer width="100%" height="100%"><BarChart data={activityData} barGap={5}><CartesianGrid vertical={false} stroke="var(--chart-grid)" strokeDasharray="4 5" /><XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 11 }} /><YAxis axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 11 }} /><Tooltip contentStyle={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12 }} /><Bar dataKey="created" name="Created" fill="var(--accent)" radius={[5, 5, 0, 0]} /><Bar dataKey="resolved" name="Resolved" fill="var(--green)" radius={[5, 5, 0, 0]} /></BarChart></ResponsiveContainer>
}
