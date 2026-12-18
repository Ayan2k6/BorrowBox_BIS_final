import { readFileSync } from 'node:fs';
import { database } from './storage.js';
import { dombra } from './translations.js';

export async function openDatabase(filename, options = {}) {
  const db = database({ filename, ...options });
  try {
    await db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
    await db.transaction(async () => {
      const columns = await db.prepare('PRAGMA table_info(items)').all();
      if (!columns.some(column => column.name === 'translations_json')) {
        await db.exec("ALTER TABLE items ADD COLUMN translations_json TEXT NOT NULL DEFAULT '{}'");
      }
      // Proofread the previously published dombra, preserving the original, photos, stock and history.
      await db.prepare("UPDATE items SET translations_json = ? WHERE title = ? AND description = ? AND translations_json = '{}' AND id IN (SELECT item_id FROM listing_publication WHERE channel = 'campus')")
        .run(JSON.stringify(dombra.translations), dombra.title, dombra.description);
    });
    // Turso does not allow writes to SQLite header pragmas. The DDL is idempotent.
    if (!options.url) await db.exec('PRAGMA user_version = 2');
  }
  catch (error) { await db.close(); throw error; }
  return db;
}

export async function seedDatabase(db, hashPassword, { demo = true } = {}) {
  if ((await db.prepare('SELECT count(*) AS count FROM categories').get()).count) return;

  const passwordHash = demo ? await hashPassword('BorrowBox24!') : null;
  await db.transaction(async () => {
    if ((await db.prepare('SELECT count(*) AS count FROM categories').get()).count) return;
    const category = db.prepare('INSERT INTO categories (slug, name_en, name_ru) VALUES (?, ?, ?)');
    for (const row of [
      ['study', 'Study essentials', 'Для учёбы'],
      ['electronics', 'Electronics', 'Электроника'],
      ['tools', 'Tools & home', 'Инструменты и дом'],
      ['outdoors', 'Outdoors', 'Отдых на природе'],
      ['hobbies', 'Hobbies', 'Хобби'],
    ]) (await category.run(...row));
    const location = db.prepare('INSERT INTO locations (name_en, name_ru) VALUES (?, ?)');
    for (const row of [
      ['Main campus', 'Главный кампус'], ['Student residence', 'Общежитие'],
      ['Library', 'Библиотека'], ['Sports center', 'Спортивный центр'],
    ]) (await location.run(...row));

    if (!demo) return;
    const user = db.prepare('INSERT INTO users (name, email, password_hash, bio) VALUES (?, ?, ?, ?)');
    (await user.run('Saken Ayan', 'ayan@borrowbox.test', passwordHash, 'Happy to lend the things I use between classes.'));
    (await user.run('Insar Batyrgeldi', 'insar@borrowbox.test', passwordHash, 'Usually around the main campus.'));
    (await user.run('Demo member', 'member@borrowbox.test', passwordHash, 'Sample account for trying the catalog.'));

    const item = db.prepare(`INSERT INTO items
      (owner_id, category_id, location_id, title, description, condition, max_days, art)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
    const samples = [
      [1, 1, 3, 'Scientific calculator', 'A scientific calculator for statistics and engineering classes. Please return it with the cover. / Научный калькулятор для занятий. Верните вместе с крышкой.', 'good', 3, 'calculator'],
      [2, 2, 1, 'Camera for a campus shoot', 'A compact camera with a strap. Useful for a class project or a walk around campus. / Компактная камера с ремешком для учебного проекта или прогулки.', 'good', 2, 'camera'],
      [3, 3, 2, 'Cordless drill set', 'A cordless drill and a small set of bits for light home tasks. / Шуруповёрт с набором бит для небольших домашних работ.', 'used', 2, 'drill'],
      [2, 5, 2, 'Acoustic guitar', 'An acoustic guitar with a soft case. Good for a practice session. / Акустическая гитара с мягким чехлом для репетиций.', 'good', 5, 'guitar'],
      [1, 4, 4, 'Two-person tent', 'A small tent with poles and pegs. Dry it before returning. / Двухместная палатка с дугами и колышками. Просушите перед возвратом.', 'good', 4, 'tent'],
      [3, 2, 1, 'Mini projector', 'A portable projector for a presentation. HDMI cable included. / Небольшой проектор для презентации. HDMI-кабель в комплекте.', 'like_new', 2, 'projector'],
      [1, 1, 3, 'Adjustable laptop stand', 'A folding stand for studying at a desk. Fits most 13 to 15 inch laptops. / Складная подставка для ноутбуков с диагональю 13–15 дюймов.', 'like_new', 7, 'stand'],
      [2, 4, 4, 'Badminton set', 'Two rackets and three shuttlecocks in a carry bag. / Две ракетки и три волана в чехле.', 'good', 3, 'rackets'],
    ];
    for (const row of samples) (await item.run(...row));
  });
}
