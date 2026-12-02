export const Platform = {
    OS: 'android',
    select: (objs: Record<string,unknown>) => objs.android ?? objs.default,
};