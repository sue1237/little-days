create table if not exists users(
 id serial primary key, username text unique not null, nickname text not null, hash text not null,
 admin boolean default false, active boolean default true, created timestamptz default now(), last_login timestamptz);
create table if not exists sessions(token text primary key, uid int references users, expires timestamptz default now()+interval '7 days');
create table if not exists places(
 id serial primary key, uid int not null references users, name text not null, kind text not null, category text not null,
 address text not null, lng float8 not null, lat float8 not null, created timestamptz default now(),
 unique(uid,id),unique(uid,name,lng,lat));
create table if not exists visits(
 id serial primary key, uid int not null, place int not null, visited timestamp not null,
 rating int not null check(rating between 1 and 5), remark text default '',created timestamptz default now(),
 foreign key(uid,place) references places(uid,id) on delete cascade);
create index if not exists history on visits(uid,place,visited desc);
create table if not exists visit_images(id serial primary key,visit int references visits on delete cascade, path text unique not null, position int);
