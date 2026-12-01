import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
  Armchair,
  FileText,
  BookOpen,
  ArrowLeft,
  Menu,
  X,
  HeartHandshake,
  PanelsTopLeft,
} from 'lucide-react';
import type {
  Character,
  CreateRoomInput,
  JoinRoomInput,
  Room,
  RoomConnection,
  RoomAction,
  RuleId,
  Session,
} from '../shared/types';
import { act, createRoom, getStatus, joinRoom, resumeRoom, restoreArchive, socket } from './api';
import type { InspirationStatus } from '../shared/inspiration';
import { getLibrary, getSession, readStored, saveToLibrary, writeStored } from './storage';
import { Logo, ThemeToggle, Toast, Spinner } from './components/ui';
import { Gateway, Library, RuleSelection, RulesModal } from './components/Lobby';
import { CharacterEditor } from './components/CharacterEditor';
import { getDndEdition, type DndEdition } from '../shared/dnd-edition';
import { RoomView } from './components/RoomView';
import { Acknowledgements } from './components/Acknowledgements';
const HostToolkit = lazy(() =>
  import('./components/HostToolkit').then((module) => ({ default: module.HostToolkit })),
);

type Page = 'welcome' | 'gateway' | 'library' | 'room' | 'host-tools';
export default function App() {
  const [page, setPage] = useState<Page>('welcome');
  const [rule, setRule] = useState<RuleId>('dnd');
  const [dndEdition, setDndEdition] = useState<DndEdition>(() =>
    readStored<string>('interlude-dnd-edition', '2014') === '2024' ? '2024' : '2014',
  );
  useEffect(() => {
    writeStored('interlude-dnd-edition', dndEdition);
  }, [dndEdition]);
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem('interlude-theme') || 'light';
    } catch {
      return 'light';
    }
  });
  const [library, setLibrary] = useState(getLibrary);
  const [room, setRoom] = useState<Room | null>(null);
  const [session, setSession] = useState<Session | null>(getSession);
  const sessionRef = useRef(session);
  const [connected, setConnected] = useState(false);
  const [recovering, setRecovering] = useState(!!session);
  const [inspirationStatus, setInspirationStatus] = useState<InspirationStatus | null>(null);
  const [editor, setEditor] = useState<{
    rule: RuleId;
    dndEdition?: DndEdition;
    initial?: Character;
    inRoom?: boolean;
  } | null>(null);
  const [rules, setRules] = useState<RuleId | null>(null);
  const [acknowledgements, setAcknowledgements] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const notify = useCallback((message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), type === 'error' ? 6000 : 3500);
  }, []);
  const acceptConnection = useCallback((value: RoomConnection, restoring = false) => {
    sessionRef.current = value.session;
    setSession(value.session);
    writeStored('interlude-session', value.session);
    setRoom(value.room);
    setRule(value.room.rule);
    setPage((current) =>
      restoring && ['host-tools', 'library'].includes(current) ? current : 'room',
    );
    setRecovering(false);
  }, []);
  useEffect(() => {
    const onConnect = () => {
      setConnected(true);
      if (sessionRef.current)
        void resumeRoom(sessionRef.current)
          .then((value) => acceptConnection(value, true))
          .catch((error) => {
            setRecovering(false);
            const message = (error as Error).message;
            if (/不存在|过期|凭证|重新加入|已离开/.test(message)) {
              sessionRef.current = null;
              setSession(null);
              writeStored('interlude-session', null);
              setRoom(null);
              setPage('welcome');
            }
            notify(message, 'error');
          });
    };
    const onDisconnect = () => setConnected(false);
    const onState = (state: Room) => setRoom(state);
    const onLeft = ({ reason }: { reason: string }) => {
      setRoom(null);
      setSession(null);
      sessionRef.current = null;
      writeStored('interlude-session', null);
      setPage('welcome');
      setEditor(null);
      notify(reason);
    };
    const onError = () => {
      setConnected(false);
      setRecovering(false);
    };
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('room:state', onState);
    socket.on('room:left', onLeft);
    socket.on('connect_error', onError);
    socket.connect();
    void getStatus()
      .then(setInspirationStatus)
      .catch(() => {});
    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('room:state', onState);
      socket.off('room:left', onLeft);
      socket.off('connect_error', onError);
      socket.disconnect();
    };
  }, [acceptConnection, notify]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('interlude-theme', theme);
    } catch {}
  }, [theme]);
  const closeEditor = useCallback(() => setEditor(null), []);
  const closeRules = useCallback(() => setRules(null), []);
  const closeAcknowledgements = useCallback(() => setAcknowledgements(false), []);
  async function action(value: RoomAction) {
    await act(value);
  }
  async function saveCharacter(card: Character) {
    if (editor?.inRoom) await act({ type: 'character', character: card });
    setLibrary(saveToLibrary(card));
    setEditor(null);
    notify(editor?.inRoom ? '角色卡已提交，请等待主持人审核。' : '角色已保存至档案。');
  }
  const go = (next: Page) => {
    if (next === 'host-tools' && room?.rule === 'dnd')
      setDndEdition(getDndEdition(room.dndEdition));
    setPage(next);
    setMobileNav(false);
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  };
  const navigation = (
    <>
      <button
        className={`nav-button ${['welcome', 'gateway', 'room'].includes(page) ? 'active' : ''}`}
        onClick={() => go(room ? 'room' : 'welcome')}
      >
        <Armchair size={22} />
        <span>{room ? '我的房间' : '入席'}</span>
      </button>
      <button
        className={`nav-button ${page === 'library' ? 'active' : ''}`}
        onClick={() => go('library')}
      >
        <FileText size={21} />
        <span>角色档案</span>
      </button>
      <button
        className={`nav-button ${page === 'host-tools' ? 'active' : ''}`}
        onClick={() => go('host-tools')}
      >
        <PanelsTopLeft size={21} />
        <span>主持人工具集</span>
      </button>
      <button
        className="nav-button"
        onClick={() => {
          setRules(room?.rule ?? rule);
          setMobileNav(false);
        }}
      >
        <BookOpen size={21} />
        <span>规则速览</span>
      </button>
    </>
  );
  return (
    <div className={`app ${page === 'room' ? 'room-app' : ''}`}>
      <aside className="sidebar">
        <button
          className="sidebar-logo"
          aria-label="幕间首页"
          onClick={() => go(room ? 'room' : 'welcome')}
        >
          <Logo />
        </button>
        <nav>{navigation}</nav>
        <div className="sidebar-bottom">
          <span className="vertical-text">THE STORY IS OURS.</span>
          <button
            className="nav-button"
            onClick={() => setAcknowledgements(true)}
            aria-label="鸣谢"
            title="鸣谢"
          >
            <HeartHandshake size={21} />
            <span>鸣谢</span>
          </button>
        </div>
      </aside>
      <div className="app-content">
        <header className="app-header">
          <div className="header-context">
            <button
              className="mobile-menu icon-button"
              onClick={() => setMobileNav((v) => !v)}
              aria-label={mobileNav ? '关闭导航' : '打开导航'}
            >
              {mobileNav ? <X size={20} /> : <Menu size={20} />}
            </button>
            <span className="mobile-logo">
              <Logo />
            </span>
            <span className="desktop-context">
              {(page === 'library' || page === 'host-tools' || page === 'room') && (
                <>
                  {page === 'room' ? '同桌空间' : '我的空间'}
                  <span className="context-slash">/</span>
                </>
              )}
              <span className="muted">
                {page === 'host-tools'
                  ? '主持人工具集'
                  : page === 'library'
                    ? '角色档案'
                    : page === 'room'
                      ? room?.name
                      : page === 'gateway'
                        ? '准备入席'
                        : '选择规则'}
              </span>
            </span>
          </div>
          <div className="header-actions">
            {room && page !== 'room' && (
              <button className="text-button" onClick={() => go('room')}>
                <ArrowLeft size={15} /> 返回房间
              </button>
            )}
            <ThemeToggle
              theme={theme}
              onToggle={() => setTheme((v) => (v === 'light' ? 'dark' : 'light'))}
            />
          </div>
        </header>
        {mobileNav && (
          <nav className="mobile-navigation">
            <div className="mobile-navigation-links">{navigation}</div>
            <button
              className="text-button mobile-acknowledgements"
              onClick={() => {
                setMobileNav(false);
                setAcknowledgements(true);
              }}
            >
              <HeartHandshake size={17} /> 鸣谢
            </button>
          </nav>
        )}
        <main className={page === 'room' ? 'room-main' : 'main-content'}>
          {recovering && <div className="connection-banner">正在找回你上一次的座位…</div>}
          {!connected && room && (
            <div className="connection-banner warning">
              与房间的连接已断开，正在重连。连接恢复后可继续操作。
            </div>
          )}
          {page === 'welcome' && (
            <RuleSelection
              dndEdition={dndEdition}
              onDndEditionChange={setDndEdition}
              onSelect={(r) => {
                setRule(r);
                setPage('gateway');
              }}
              onRules={setRules}
              onLibrary={() => go('library')}
            />
          )}
          {page === 'gateway' && (
            <Gateway
              key={rule}
              rule={rule}
              dndEdition={dndEdition}
              onDndEditionChange={setDndEdition}
              onBack={() => go('welcome')}
              onCreate={async (input: CreateRoomInput) => {
                acceptConnection(await createRoom(input));
                notify('房间已创建，把房间码分享给同伴吧。');
              }}
              onRestore={async (file, nickname) => {
                acceptConnection(await restoreArchive(file, nickname, rule, dndEdition));
                notify('房间已恢复，可在全局存档中复制同伴的席位恢复码。');
              }}
              onJoin={async (input: JoinRoomInput) => {
                acceptConnection(await joinRoom(input));
                notify('已经入席，欢迎来到这段故事。');
              }}
            />
          )}
          {page === 'library' && (
            <Library
              cards={library}
              dndEdition={dndEdition}
              onDndEditionChange={setDndEdition}
              onCreate={(r) => setEditor({ rule: r, dndEdition })}
              onEdit={(card) =>
                setEditor({
                  rule: card.rule,
                  dndEdition: getDndEdition(card.dndEdition),
                  initial: card,
                })
              }
              onImport={(card) => {
                setLibrary(saveToLibrary(card));
                notify(`「${card.name}」已导入。`);
              }}
              onDelete={(id) => {
                const next = library.filter((c) => c.id !== id);
                writeStored('interlude-library', next);
                setLibrary(next);
                notify('角色档案已移除。');
              }}
            />
          )}
          {page === 'room' && room && session && (
            <RoomView
              room={room}
              session={session}
              connected={connected}
              inspirationStatus={inspirationStatus}
              library={library}
              onAction={action}
              onEdit={(card) =>
                setEditor({
                  rule: room.rule,
                  dndEdition: getDndEdition(room.dndEdition),
                  initial: card ?? undefined,
                  inRoom: true,
                })
              }
              onRules={() => setRules(room.rule)}
              onHostToolkit={() => go('host-tools')}
              notify={notify}
            />
          )}
          {page === 'host-tools' && (
            <Suspense
              fallback={
                <div className="toolkit-loading" role="status">
                  <Spinner />
                  正在打开主持人工具集…
                </div>
              }
            >
              <HostToolkit
                dndEdition={dndEdition}
                onDndEditionChange={setDndEdition}
                room={room}
                memberId={session?.memberId}
                onAction={action}
                onReturnRoom={() => go('room')}
                notify={notify}
              />
            </Suspense>
          )}
        </main>
      </div>
      {editor && (
        <CharacterEditor
          key={editor.initial?.id ?? editor.rule}
          {...editor}
          policy={editor.inRoom ? room?.creationPolicy : undefined}
          onSave={saveCharacter}
          onClose={closeEditor}
        />
      )}
      {rules && (
        <RulesModal
          rule={rules}
          dndEdition={page === 'room' ? getDndEdition(room?.dndEdition) : dndEdition}
          onClose={closeRules}
        />
      )}
      {acknowledgements && <Acknowledgements onClose={closeAcknowledgements} />}
      {toast && <Toast {...toast} />}
    </div>
  );
}
