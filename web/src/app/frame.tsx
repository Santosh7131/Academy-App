// The frame around a signed-in person's pages, as in design/comps/web/home.html: a sidebar on a computer (the mark and the
// tuition's name, the pages, and the person at the bottom with their menu), and on a phone or a narrow window a bar along the
// top whose Menu button opens the same list. Tab goes through the sidebar first, then the page.
import { useState, type ReactNode } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router';
import { Icon, type IconName } from '@/components/icon';
import { Brand } from '@/components/page';
import { Avatar } from '@/components/ui/bits';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, Menu, MenuContent, MenuHeading, MenuItem, MenuSeparator, MenuTrigger } from '@/components/ui/overlays';
import { cn } from '@/lib/cn';
import { homeOf, session, useSession } from '@/lib/session';

export type NavDef = {
  to: string;
  label: string;
  icon: IconName;
  count?: number | null;
  /** Addresses that belong to this item too ("/t/groups" under Groups & courses). */
  also?: string[];
  /** Only this exact address (Home). */
  end?: boolean;
};

/** A line in the person's menu: a page to open or something to do. */
export type AccountItem = { label: string; icon: IconName; to?: string; run?: () => void; checked?: boolean };

const isActive = (path: string, item: NavDef) =>
  [item.to, ...(item.also ?? [])].some((p) => (item.end ? path === p : path === p || path.startsWith(`${p}/`)));

function NavItem({ item, path, onGo }: { item: NavDef; path: string; onGo?: () => void }) {
  const active = isActive(path, item);
  return (
    <Link
      to={item.to}
      onClick={onGo}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'grid h-9 shrink-0 grid-cols-[1.125rem_1fr_auto] items-center gap-2.5 rounded-md px-2 font-medium no-underline outline-none focus-visible:outline-2 focus-visible:outline-foreground pointer-coarse:h-11',
        active ? 'bg-accent text-foreground' : 'text-muted-foreground hover:bg-accent hover:text-foreground',
      )}
    >
      <Icon name={item.icon} />
      <span className="truncate">{item.label}</span>
      {item.count != null && <span className="text-xs tabular-nums text-muted-foreground">{item.count}</span>}
    </Link>
  );
}

/** The person's own menu: switching between their tuitions, their pages that are not in the list, and logging out. */
function useAccountItems(extra: AccountItem[]): AccountItem[] {
  const s = useSession();
  const navigate = useNavigate();
  const home = homeOf(s.user?.role);
  const tuitions: AccountItem[] =
    s.activeTuitions.length > 1
      ? s.activeTuitions.map((t) => ({
          label: t.name,
          icon: 'school-line' as IconName,
          checked: t.id === s.tuition?.id,
          run: () => {
            session.chooseTuition(t.id);
            navigate(home);
          },
        }))
      : [];
  return [...tuitions, ...extra, { label: 'Log out', icon: 'exit-line', run: () => void session.signOut() }];
}

function AccountMenu({ items }: { items: AccountItem[] }) {
  const s = useSession();
  const navigate = useNavigate();
  const role = s.isTeacher ? (s.tuition?.role === 'owner' ? 'Owner' : 'Tutor') : 'Student';
  const tuitions = items.filter((i) => i.checked !== undefined);
  const rest = items.filter((i) => i.checked === undefined);
  return (
    <div className="mt-2 border-t border-border pt-2">
      <Menu>
        <MenuTrigger className="flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-left outline-none hover:bg-accent focus-visible:outline-2 focus-visible:outline-foreground data-[popup-open]:bg-accent">
          <Avatar name={s.user?.display_name ?? ''} />
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block truncate font-medium">{s.user?.display_name}</span>
            <small className="block truncate text-xs text-muted-foreground">{role}</small>
          </span>
          <Icon name="up-line" className="size-4 text-muted-foreground" />
        </MenuTrigger>
        <MenuContent side="top" align="start">
          <MenuHeading>Logged in as {s.user?.username}</MenuHeading>
          {tuitions.length > 0 && (
            <>
              <MenuSeparator />
              <MenuHeading>Your tuitions</MenuHeading>
              {tuitions.map((i) => (
                <MenuItem key={i.label} onClick={i.run}>
                  <Icon name={i.checked ? 'check-line' : 'school-line'} className={cn('size-4', !i.checked && 'opacity-0')} />
                  <span className="truncate">{i.label}</span>
                </MenuItem>
              ))}
            </>
          )}
          <MenuSeparator />
          {rest.map((i) => (
            <MenuItem key={i.label} onClick={() => (i.to ? navigate(i.to) : i.run?.())}>
              <Icon name={i.icon} className="size-4 text-muted-foreground" />
              {i.label}
            </MenuItem>
          ))}
        </MenuContent>
      </Menu>
    </div>
  );
}

/** On a phone: the same pages and the person's menu, in a box over the page. */
function PhoneMenu({ nav, path, items }: { nav: NavDef[]; path: string; items: AccountItem[] }) {
  const s = useSession();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)} aria-haspopup="dialog">
        <Icon name="menu-line" className="size-4" />
        Menu
      </Button>
      <DialogContent title={s.user?.display_name ?? 'Menu'} description={s.tuition?.name}>
        <nav aria-label="Pages" className="flex flex-col gap-1">
          {nav.map((item) => (
            <NavItem key={item.to} item={item} path={path} onGo={close} />
          ))}
        </nav>
        <div className="mt-3 flex flex-col gap-1 border-t border-border pt-3">
          {items.map((i) => (
            <button
              key={i.label}
              type="button"
              onClick={() => {
                close();
                if (i.to) navigate(i.to);
                else i.run?.();
              }}
              className="grid h-11 cursor-pointer grid-cols-[1.125rem_1fr] items-center gap-2.5 rounded-md px-2 text-left font-medium text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-foreground"
            >
              <Icon name={i.checked === undefined ? i.icon : i.checked ? 'check-line' : 'school-line'} />
              <span className="truncate">{i.label}</span>
            </button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Moves the keyboard past the sidebar to the page. Shown only while it has the keyboard. */
function SkipToPage() {
  return (
    <button
      type="button"
      onClick={() => document.querySelector<HTMLElement>('main')?.focus()}
      className="fixed left-3 top-3 z-30 -translate-y-24 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground focus:translate-y-0"
    >
      Skip to the page
    </button>
  );
}

export function Frame({ nav, account = [], children }: { nav: NavDef[]; account?: AccountItem[]; children?: ReactNode }) {
  const s = useSession();
  const { pathname } = useLocation();
  const home = homeOf(s.user?.role);
  const items = useAccountItems(account);
  return (
    <div className="grid min-h-dvh grid-cols-1 desk:grid-cols-[14.5rem_minmax(0,1fr)]">
      <SkipToPage />
      <nav aria-label="AnyTutor" className="sticky top-0 hidden h-dvh flex-col gap-1 overflow-y-auto border-r border-border bg-sidebar p-3 desk:flex">
        <Brand to={home} sub={s.tuition?.name} className="px-2 pb-3 pt-1.5" />
        {nav.map((item) => (
          <NavItem key={item.to} item={item} path={pathname} />
        ))}
        <div className="mt-auto">
          <AccountMenu items={items} />
        </div>
      </nav>
      <div className="min-w-0">
        <div className="sticky top-0 z-[1] flex items-center justify-between gap-3 border-b border-border bg-background px-4 py-2.5 desk:hidden">
          <Brand to={home} sub={s.tuition?.name} />
          <PhoneMenu nav={nav} path={pathname} items={items} />
        </div>
        {children ?? <Outlet />}
      </div>
    </div>
  );
}
