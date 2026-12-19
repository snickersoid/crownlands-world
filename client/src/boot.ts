// Дрон 24.11 (ROT-CSS): на телефоне index.html — рамка, которая поворачивает игру в горизонталь;
// сама игра грузится внутри рамки. В рамке игру не запускаем. Прежняя точка входа — boot-main.ts.
if (!(window as unknown as { __kwRot?: unknown }).__kwRot) void import('./boot-main');
