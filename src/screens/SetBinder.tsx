import { BackButton, BottomBar, Screen, Segmented } from '../components/Chrome';
import { CardFace, EmptyPocket } from '../components/CardFace';
import { useEffect } from 'react';
import { baseSections, cardKey, insertSections, isLive, pagesOf, refreshProduct, useProduct } from '../data/catalog';
import { copyValue, moneyTotal, priceText } from '../lib/estimate';
import { photoFor, usePhotoVersion } from '../lib/photos';
import { go, href, type Route } from '../lib/router';
import { friendPhotoKey, useFriends, type Friend, type SharedCopy } from '../lib/share';
import { productStats } from '../lib/stats';
import { addBinder, copiesByCard, noteUse, removeBinder, useCollection } from '../lib/store';
import type { Card, Copy, Product, Section } from '../types';
import { Loading, NotFound } from './NotFound';

function Pocket({ product, section, card, copies }: { product: Product; section: Section; card: Card; copies: Copy[] | undefined }) {
  const to = href(['card', product.id, section.id, card.n]);
  if (copies && copies.length > 0) {
    const value = copies.length === 1 ? priceText(product, section, card, copies[0].version, copies[0].condition) : moneyTotal(copies.reduce((sum, c) => sum + copyValue(c), 0));
    return (
      <a className="pocket" href={to} aria-label={`${card.p}, number ${card.n}, owned${copies.length > 1 ? `, ${copies.length - 1} spare` : ''}`}>
        <CardFace card={card} photo={photoFor(cardKey(product.id, section.id, card.n))?.thumb} />
        {copies.length > 1 ? <span className="pocket-dupes">×{copies.length}</span> : null}
        <span className="pocket-foot">
          <span>{value}</span>
          <span className="dim">×{copies.length}</span>
        </span>
      </a>
    );
  }
  return (
    <a className="pocket" href={to} aria-label={`${card.p}, number ${card.n}, missing`}>
      <EmptyPocket card={card} />
      <span className="pocket-foot pocket-foot-need">
        <span>{card.po ? '' : priceText(product, section, card)}</span>
        <span>need</span>
      </span>
    </a>
  );
}

/** A pocket in a friend's binder: their copy, outlined when you hold it too. */
function FriendPocket({ friend, product, section, card, copies, mine }: { friend: Friend; product: Product; section: Section; card: Card; copies: SharedCopy[] | undefined; mine: boolean }) {
  const to = href(['card', product.id, section.id, card.n]);
  if (copies && copies.length > 0) {
    const photo = photoFor(friendPhotoKey(friend.id, cardKey(product.id, section.id, card.n)));
    return (
      <a className={mine ? 'pocket pocket-both' : 'pocket'} href={to} aria-label={`${card.p}, number ${card.n}, ${friend.name} has ${copies.length}, ${mine ? 'you have it too' : 'you need it'}`}>
        <CardFace card={card} photo={photo?.thumb} />
        {copies.length > 1 ? <span className="pocket-dupes">×{copies.length}</span> : null}
        <span className="pocket-foot">
          <span className={mine ? 'dim' : 'pocket-want'}>{mine ? 'you have' : 'you need'}</span>
          <span className="dim">×{copies.length}</span>
        </span>
      </a>
    );
  }
  return (
    <a className="pocket" href={to} aria-label={`${card.p}, number ${card.n}, ${friend.name} does not have it`}>
      <EmptyPocket card={card} />
      <span className="pocket-foot pocket-foot-need">
        <span />
        <span>{mine ? 'yours' : ''}</span>
      </span>
    </a>
  );
}

export function SetBinder({ route }: { route: Route }) {
  const state = useCollection();
  usePhotoVersion();
  const id = route.parts[1] ?? '';
  const { product, status } = useProduct(id);
  // Opening a set counts towards which tab the app opens on.
  const kind = product?.category;
  useEffect(() => {
    if (kind) noteUse(kind);
  }, [id, kind]);
  const friends = useFriends();
  if (!product) return status === 'loading' ? <Loading what="DOWNLOADING SET…" /> : <NotFound />;

  const byCard = copiesByCard(state);
  const inBinders = state.binders.includes(id) || state.copies.some((c) => c.product === id);
  const live = isLive(id);
  const remove = () => {
    const held = state.copies.filter((c) => c.product === id).length;
    const ok = window.confirm(held ? `Remove ${product.name} and the ${held} cards recorded in it? This cannot be undone.` : `Remove ${product.name} from your binders?`);
    if (!ok) return;
    removeBinder(id);
    go([]);
  };
  // Friends who sent cards from this set: the switch at the top shows their binder instead.
  const holders = friends.filter((f) => f.copies.some((c) => c.product === id));
  const friend = holders.find((f) => f.id === route.query.get('who'));
  const theirs = new Map<string, SharedCopy[]>();
  for (const c of friend?.copies ?? []) {
    if (c.product !== id) continue;
    const key = cardKey(c.product, c.section, c.n);
    const list = theirs.get(key);
    if (list) list.push(c);
    else theirs.set(key, [c]);
  }
  const shown: Map<string, unknown[]> = friend ? theirs : byCard;
  const who = friend?.id;
  const stats = productStats(product, byCard, state.copies);
  const bases = baseSections(product);
  const inserts = insertSections(product);

  const tab = route.query.get('s') ?? bases[0].id;
  const showingInserts = tab === 'inserts';
  const insert = showingInserts ? (inserts.find((s) => s.id === route.query.get('i')) ?? inserts[0]) : undefined;
  const section = showingInserts ? insert : (bases.find((s) => s.id === tab) ?? bases[0]);
  if (!section) return <NotFound />;

  const pages = pagesOf(section.cards);
  const sectionOwned = section.cards.filter((c) => shown.has(cardKey(product.id, section.id, c.n))).length;
  let theirOwned = 0;
  for (const s of bases) for (const c of s.cards) if (theirs.has(cardKey(product.id, s.id, c.n))) theirOwned++;
  const spares = [...theirs.values()].filter((l) => l.length > 1).length;
  const youNeed = [...theirs.keys()].filter((k) => !byCard.has(k)).length;
  const owned = friend ? theirOwned : stats.owned;
  const percent = stats.total ? (owned / stats.total) * 100 : 0;

  return (
    <Screen>
      <header className="set-head">
        <div className="set-head-title">
          <BackButton to={href([])} label="Back to all binders" />
          <div>
            <h1 className={product.name.length > 14 ? 'display-l is-longer' : product.name.length > 8 ? 'display-l is-long' : 'display-l'}>{product.name.toUpperCase()}</h1>
            <div className="sub">{[product.season, product.brand].filter(Boolean).join(' ')}</div>
          </div>
        </div>
        <div className="set-head-count">
          <div className="display-l">
            {owned}
            <span className="dim-ink">/{stats.total}</span>
          </div>
          <div className="mono-strong">{friend ? `${youNeed} you need · ${spares} spare` : `worth ${moneyTotal(stats.value)}`}</div>
        </div>
      </header>

      {holders.length > 0 ? (
        <Segmented<string>
          label="Whose cards"
          value={who ?? ''}
          options={[{ id: '', label: 'Mine' }, ...holders.map((f) => ({ id: f.id, label: f.name }))]}
          onChange={(v) => go(['set', product.id], { s: route.query.get('s') ?? undefined, i: route.query.get('i') ?? undefined, who: v || undefined })}
        />
      ) : null}

      <div className="progress" role="img" aria-label={`${owned} of ${stats.total} cards ${friend ? `held by ${friend.name}` : 'owned'}`}>
        <span style={{ width: `${percent}%` }} />
      </div>

      <div className="tabs" role="tablist">
        {bases.map((s) => (
          <a
            key={s.id}
            role="tab"
            aria-selected={!showingInserts && s.id === section.id}
            className={!showingInserts && s.id === section.id ? 'is-on' : ''}
            href={href(['set', product.id], { s: s.id, who })}
          >
            {s.name} {/^\d+$/.test(s.cards[s.cards.length - 1].n) ? `${s.cards[0].n}–${s.cards[s.cards.length - 1].n}` : `(${s.cards.length})`}
          </a>
        ))}
        {inserts.length > 0 ? (
          <a role="tab" aria-selected={showingInserts} className={showingInserts ? 'is-on' : ''} href={href(['set', product.id], { s: 'inserts', who })}>
            Inserts
          </a>
        ) : null}
      </div>

      {showingInserts && insert ? (
        <label className="field field-inline insert-pick">
          <span className="field-label">Insert set</span>
          <select value={insert.id} onChange={(e) => go(['set', product.id], { s: 'inserts', i: e.target.value, who })}>
            {inserts.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.cards.length})
              </option>
            ))}
          </select>
        </label>
      ) : null}

      <p className="mono-note legend">
        {friend
          ? `${section.name}: ${friend.name} has ${sectionOwned} of ${section.cards.length}. Outlined cards you have too; ×2 and up are their spares. Sent ${new Date(friend.received).toLocaleDateString()}.`
          : `${section.name}: ${sectionOwned} of ${section.cards.length} in. Values marked ~ are estimates.`}
      </p>

      {friend ? null : (
        <details className="advanced">
          <summary>Set options: sleeve or regrade all, source, remove</summary>
          {product.source.startsWith('file:') ? (
            <p className="panel-text">
              Loaded from your file {product.source.slice(5)}
              {product.fetched ? ` on ${new Date(product.fetched).toLocaleDateString()}` : ''}. It is kept on this device and in your backups.
            </p>
          ) : (
            <p className="panel-text">
              Checklist from{' '}
              <a href={product.source} target="_blank" rel="noreferrer">
                {product.source.replace(/^https?:\/\/(www\.)?/, '').split('/')[0]}
              </a>
              {product.fetched ? `, downloaded ${new Date(product.fetched).toLocaleDateString()}` : ''}.
            </p>
          )}
          <div className="row-buttons">
            {inBinders ? null : (
              <button type="button" className="btn btn-ink" onClick={() => addBinder(id)}>
                Add to my binders
              </button>
            )}
            {live ? (
              <button type="button" className="btn" onClick={() => void refreshProduct(id)}>
                Refresh cards and prices
              </button>
            ) : null}
            {inBinders ? (
              <a className="btn" href={href(['manage', id])}>
                Sleeve or regrade every card
              </a>
            ) : null}
            {inBinders ? (
              <button type="button" className="link-danger" onClick={remove}>
                Remove this set
              </button>
            ) : null}
          </div>
        </details>
      )}

      <div className="pages">
        {pages.map((cards, i) => {
          const inPage = cards.filter((c) => shown.has(cardKey(product.id, section.id, c.n))).length;
          return (
            <section key={i} className="page" aria-label={`Page ${i + 1}`}>
              <div className="page-head">
                <span>
                  PAGE {i + 1} / {pages.length}
                </span>
                <span>
                  {cards[0].n}–{cards[cards.length - 1].n} · {inPage} IN
                </span>
              </div>
              <div className="page-grid">
                {cards.map((card) => {
                  const key = cardKey(product.id, section.id, card.n);
                  return friend ? (
                    <FriendPocket key={card.n} friend={friend} product={product} section={section} card={card} copies={theirs.get(key)} mine={byCard.has(key)} />
                  ) : (
                    <Pocket key={card.n} product={product} section={section} card={card} copies={byCard.get(key)} />
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      <BottomBar
        left={{ label: 'BINDER', to: href(['set', product.id]), active: true }}
        right={{ label: `MISSING ${stats.missing.length}`, to: href(['set', product.id, 'missing']) }}
        scanSet={product.id}
      />
    </Screen>
  );
}
