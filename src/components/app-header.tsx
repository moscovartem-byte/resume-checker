import { Link } from '@tanstack/react-router';
import { ArrowUpRight, FileCheck2, ShieldCheck } from 'lucide-react';
import { Button } from './ui/button';

export function AppHeader() {
  return <header className="app-header"><div className="header-inner">
    <Link to="/" className="brand"><span className="brand-icon"><FileCheck2 size={21}/></span><span>Резюме<span className="brand-sub">под вакансию</span></span></Link>
    <nav aria-label="Основная навигация">
      <Button variant="ghost" asChild><Link to="/" activeProps={{ className: 'nav-active' }} activeOptions={{ exact: true }}>Проверка</Link></Button>
      <Button variant="ghost" asChild><Link to="/history" activeProps={{ className: 'nav-active' }}>Мои проверки <ArrowUpRight size={14}/></Link></Button>
      <Button variant="ghost" asChild><Link to="/metrics" activeProps={{ className: 'nav-active' }}>Метрики</Link></Button>
    </nav><span className="header-private"><ShieldCheck size={15}/> Без личных данных</span>
  </div></header>;
}