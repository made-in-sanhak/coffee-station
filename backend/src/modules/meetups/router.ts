import { Router } from 'express';
import type { PoolConnection, RowDataPacket, ResultSetHeader } from 'mysql2/promise';
import { pool } from '../../config/db';
import { transaction } from '../../config/transaction';
import { AppError } from '../../common/AppError';
import { ok } from '../../common/response';
import { actor } from '../community/auth';
import { id, integer, object, text, queryNumber } from '../community/validation';

type Db = typeof pool | PoolConnection;
const router = Router();
async function meetup(db: Db, meetupId: string, lock = false) {
  const [rows] = await db.execute<RowDataPacket[]>(
    `SELECT *, CAST(id AS CHAR) meetup_id, CAST(host_id AS CHAR) host,
      CAST(cafe_id AS CHAR) cafe FROM meetups WHERE id=?${lock ? ' FOR UPDATE' : ''}`, [meetupId]);
  if (!rows.length || rows[0].cancelled) throw new AppError(404, '모임을 찾을 수 없습니다.');
  return rows[0];
}
async function detail(db: Db, meetupId: string, userId?: string) {
  const row = await meetup(db, meetupId);
  const [members] = await db.execute<RowDataPacket[]>(
    `SELECT CAST(u.user_id AS CHAR) id,u.nickname FROM meetup_members m
      JOIN users u ON u.user_id=m.user_id WHERE m.meetup_id=? ORDER BY (m.user_id=?) DESC,m.joined_at,m.user_id`,
    [meetupId, row.host]);
  const [hosts] = await db.execute<RowDataPacket[]>('SELECT nickname FROM users WHERE user_id=?', [row.host]);
  return { id: row.meetup_id, hostId: row.host, hostNickname: hosts[0].nickname,
    cafeId: row.cafe ?? undefined, title: row.title, description: row.description,
    category: row.category, placeName: row.place_name, address: row.address,
    startsAt: new Date(row.starts_at).toISOString(), capacity: row.capacity,
    memberCount: members.length, joined: members.some(m => m.id === userId), members };
}
async function participant(db: Db, meetupId: string, userId: string) {
  const [rows] = await db.execute<RowDataPacket[]>(
    'SELECT 1 FROM meetup_members WHERE meetup_id=? AND user_id=?', [meetupId, userId]);
  if (!rows.length) throw new AppError(403, '모임 참가자만 대화를 이용할 수 있습니다.');
}
router.get('/', async (req, res) => {
  const user = await actor(req);
  const category = req.query.category === undefined ? '' : text(req.query.category, '분류', 30);
  const query = req.query.query === undefined ? '' : text(req.query.query, '검색', 100, true);
  const cafeId = req.query.cafeId === undefined ? null : id(req.query.cafeId);
  const latitude = req.query.latitude === undefined ? null : queryNumber(req.query.latitude,'위도',-90,90);
  const longitude = req.query.longitude === undefined ? null : queryNumber(req.query.longitude,'경도',-180,180);
  if ((latitude === null) !== (longitude === null)) throw new AppError(400,'위도와 경도를 함께 입력해 주세요.');
  const radius = req.query.radius === undefined ? 1000 : queryNumber(req.query.radius,'반경',1,100000);
  const order = req.query.sort === 'latest' ? 'created_at DESC,id DESC' : 'starts_at,id';
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT CAST(id AS CHAR) id FROM meetups WHERE cancelled=FALSE AND starts_at>?
      AND (?='' OR ?='전체' OR category=?) AND (?='' OR LOCATE(?,CONCAT(title,' ',place_name,' ',address))>0)
      AND (? IS NULL OR cafe_id=?) ORDER BY ${order} LIMIT 200`,
    [new Date(),category,category,category,query,query,cafeId,cafeId]);
  const details = await Promise.all(rows.map(async row => {
    try { return await detail(pool,row.id,user?.id); }
    catch (error) {
      // A meetup may be cancelled after the list IDs were selected.
      if (error instanceof AppError && error.status === 404) return null;
      throw error;
    }
  }));
  const values = details.filter((value): value is NonNullable<typeof value> => value !== null);
  if (latitude === null || longitude === null) { res.json(ok(values)); return; }
  const located = await Promise.all(values.map(async value => {
    if (!value.cafeId) return null;
    const [cafes] = await pool.execute<RowDataPacket[]>('SELECT latitude,longitude FROM cafes WHERE cafe_id=?',[value.cafeId]);
    const cafe = cafes[0];
    if (cafe?.latitude == null || cafe.longitude == null) return null;
    const rad = Math.PI / 180;
    const a = Math.sin((Number(cafe.latitude)-latitude)*rad/2)**2 + Math.cos(latitude*rad)*Math.cos(Number(cafe.latitude)*rad)*Math.sin((Number(cafe.longitude)-longitude)*rad/2)**2;
    const distanceMeters = Math.round(6371000*2*Math.asin(Math.sqrt(Math.min(1,a))));
    return distanceMeters <= radius ? {...value,latitude:Number(cafe.latitude),longitude:Number(cafe.longitude),distanceMeters} : null;
  }));
  res.json(ok(located.filter(value => value !== null)));
});
router.post('/', async (req, res) => {
  const user = (await actor(req,true))!;
  const input = object(req.body);
  const title = text(input.title,'모임 제목',100);
  const description = text(input.description,'모임 소개',2000);
  const category = text(input.category,'분류',30);
  if (!['카공','브런치','커피 투어','번개'].includes(category)) throw new AppError(400,'지원하지 않는 모임 분류입니다.');
  const startsAt = text(input.startsAt,'모임 시간',40);
  const time = new Date(startsAt);
  if (!/(Z|[+-]\d{2}:\d{2})$/.test(startsAt) || !Number.isFinite(time.getTime()) || time.getTime() <= Date.now())
    throw new AppError(400,'시간대를 포함한 미래 모임 시간을 입력해 주세요.');
  const capacity = integer(input.capacity,'정원',2,50);
  const cafeId = input.cafeId == null ? null : id(input.cafeId);
  let placeName = text(input.placeName,'장소',150);
  let address = text(input.address ?? '','주소',300,true);
  const value = await transaction(async conn => {
    if (cafeId) {
      const [cafes] = await conn.execute<RowDataPacket[]>('SELECT name,address FROM cafes WHERE cafe_id=?',[cafeId]);
      if (!cafes.length) throw new AppError(404,'카페를 찾을 수 없습니다.');
      placeName = cafes[0].name; address = cafes[0].address ?? '';
    }
    const [created] = await conn.execute<ResultSetHeader>(
      'INSERT INTO meetups(host_id,cafe_id,title,description,category,place_name,address,starts_at,capacity) VALUES(?,?,?,?,?,?,?,?,?)',
      [user.id,cafeId,title,description,category,placeName,address,time,capacity]);
    const meetupId = String(created.insertId);
    await conn.execute('INSERT INTO meetup_members(meetup_id,user_id) VALUES(?,?)',[meetupId,user.id]);
    return detail(conn,meetupId,user.id);
  });
  res.status(201).json(ok(value));
});
router.get('/:id', async (req,res) => {
  const user = await actor(req);
  res.json(ok(await detail(pool,id(req.params.id),user?.id)));
});
router.post('/:id/join', async (req,res) => {
  const user = (await actor(req,true))!;
  const meetupId = id(req.params.id);
  const value = await transaction(async conn => {
    const row = await meetup(conn,meetupId,true);
    const current = await detail(conn,meetupId,user.id);
    if (current.joined) return current;
    if (new Date(row.starts_at).getTime() <= Date.now()) throw new AppError(409,'이미 시작한 모임입니다.');
    if (current.memberCount >= row.capacity) throw new AppError(409,'모임 정원이 찼습니다.');
    await conn.execute('INSERT INTO meetup_members(meetup_id,user_id) VALUES(?,?)',[meetupId,user.id]);
    return detail(conn,meetupId,user.id);
  });
  res.json(ok(value));
});
router.delete('/:id/join', async (req,res) => {
  const user = (await actor(req,true))!;
  const meetupId = id(req.params.id);
  const value = await transaction(async conn => {
    const row = await meetup(conn,meetupId,true);
    if (row.host === user.id) throw new AppError(409,'모임장은 모임 취소를 이용해 주세요.');
    await conn.execute('DELETE FROM meetup_members WHERE meetup_id=? AND user_id=?',[meetupId,user.id]);
    return detail(conn,meetupId,user.id);
  });
  res.json(ok(value));
});
router.delete('/:id', async (req,res) => {
  const user = (await actor(req,true))!;
  const meetupId = id(req.params.id);
  await transaction(async conn => {
    const row = await meetup(conn,meetupId,true);
    if (row.host !== user.id) throw new AppError(403,'모임장만 취소할 수 있습니다.');
    await conn.execute('UPDATE meetups SET cancelled=TRUE WHERE id=?',[meetupId]);
  });
  res.json(ok(null));
});
router.get('/:id/messages', async (req,res) => {
  const user = (await actor(req,true))!;
  const meetupId = id(req.params.id);
  const before = req.query.before === undefined ? null : id(req.query.before);
  const messages = await transaction(async conn => {
    await meetup(conn,meetupId,true);
    await participant(conn,meetupId,user.id);
    const [rows] = await conn.execute<RowDataPacket[]>(
      `SELECT CAST(m.id AS CHAR) id,u.nickname authorNickname,m.text,UNIX_TIMESTAMP(m.created_at) createdAtEpoch
       FROM meetup_messages m JOIN users u ON u.user_id=m.author_id
       WHERE m.meetup_id=? AND (? IS NULL OR m.id<?) ORDER BY m.id DESC LIMIT 100`,[meetupId,before,before]);
    return rows.reverse().map(({createdAtEpoch, ...message}) => ({
      ...message, createdAt: new Date(Number(createdAtEpoch) * 1000).toISOString(),
    }));
  });
  res.json(ok(messages));
});
router.post('/:id/messages', async (req,res) => {
  const user = (await actor(req,true))!;
  const meetupId = id(req.params.id);
  const message = text(object(req.body).text,'대화',1000);
  const value = await transaction(async conn => {
    await meetup(conn,meetupId,true);
    await participant(conn,meetupId,user.id);
    const [created] = await conn.execute<ResultSetHeader>(
      'INSERT INTO meetup_messages(meetup_id,author_id,text) VALUES(?,?,?)',[meetupId,user.id,message]);
    const [rows] = await conn.execute<RowDataPacket[]>(
      'SELECT CAST(id AS CHAR) id,text,UNIX_TIMESTAMP(created_at) createdAtEpoch FROM meetup_messages WHERE id=?',[created.insertId]);
    const {createdAtEpoch, ...saved} = rows[0];
    return {...saved,authorNickname:user.nickname,
      createdAt:new Date(Number(createdAtEpoch) * 1000).toISOString()};
  });
  res.status(201).json(ok(value));
});
export default router;