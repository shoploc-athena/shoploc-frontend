function toWeek(ranges) {
    if (!Array.isArray(ranges)) throw new Error('Invalid opening hours response');
    const week = Array.from({ length: 7 }, () => []);
    for (const range of ranges) {
        if (!range || !Number.isInteger(range.dayOfWeek) || range.dayOfWeek < 1 || range.dayOfWeek > 7
            || typeof range.openTime !== 'string' || typeof range.closeTime !== 'string') {
            throw new Error('Invalid opening hours response');
        }
        week[range.dayOfWeek - 1].push({ openTime: range.openTime, closeTime: range.closeTime });
    }
    return week;
}

export function createOpeningHoursService(dispatch) {
    return {
        async load(storeId) {
            const response = await dispatch(
                (_dispatch, _getState, { api }) => api(`/api/stores/${encodeURIComponent(storeId)}/opening-hours`),
            );
            if (!response.ok) throw new Error('Opening hours request failed');
            return toWeek(await response.json());
        },
        async save(storeId, week) {
            const ranges = week.flatMap(({ dayOfWeek, slots }) => (
                slots.map(({ openTime, closeTime }) => ({ dayOfWeek, openTime, closeTime }))
            ));
            const response = await dispatch(
                (_dispatch, _getState, { api }) => api(`/api/stores/${encodeURIComponent(storeId)}/opening-hours`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(ranges),
                }),
            );
            if (!response.ok) throw new Error('Opening hours save failed');
        },
    };
}
