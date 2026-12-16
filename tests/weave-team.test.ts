import { describe, it, expect } from 'vitest';
import {
  canManagePeople, canRecordAttendance, deriveDayStanding, employmentStatusOf,
  groupWorkByDay, monthlySummary, nextShootOn, sayDone, sayLeaving, sayLoad,
  saySchedule, sayTeam, sayTenure, sayWorkingDays, worksHere, type TeamMember, type WorkingWeek,
} from '@/weave/team/shape';
import { applyPeopleFilters, filterPeople, type PeopleFilters } from '@/weave/team/register';

/**
 * Who works here.
 *
 * Employment is the only relationship in this system that is recorded rather
 * than derived from an edge, so what counts as working here is worth pinning.
 */
const member = (over: Partial<TeamMember> & { id: string; name: string }): TeamMember => ({
  email: null, phone: null, joinedAt: '2026-01-01T00:00:00Z', leftAt: null,
  avatarPath: null, booked: 0,
  departments: [], positions: [],
  managerId: null, managerName: null, employeeCode: null, employmentType: null,
  address: null, suspendedAt: null, systemRole: 'staff',
  workingDays: null, schedulePattern: null, ...over,
});

describe('working here', () => {
  it('is joined and not gone', () => {
    expect(worksHere(member({ id: 'a', name: 'Emeka' }))).toBe(true);
  });

  it('ends when they leave, and the row stays', () => {
    const gone = member({ id: 'a', name: 'Emeka', leftAt: '2026-06-01T00:00:00Z' });
    expect(worksHere(gone)).toBe(false);
    expect(gone.name).toBe('Emeka');
  });
});

describe('how a team says itself', () => {
  it('states the count plainly', () => {
    expect(sayTeam([member({ id: 'a', name: 'You' })])).toBe('1 member.');
  });

  it('says nothing is there when nothing is', () => {
    expect(sayTeam([])).toBe('No team members.');
  });

  it('counts only the ones still here, and mentions the ones who left', () => {
    expect(sayTeam([
      member({ id: 'a', name: 'You' }),
      member({ id: 'b', name: 'Emeka' }),
      member({ id: 'c', name: 'Old', leftAt: '2026-06-01T00:00:00Z' }),
    ])).toBe('2 members, 1 former.');
  });

  /* Someone who has left is not counted among the people who work here. */
  it('reads a sole remaining member as one, not three', () => {
    expect(sayTeam([
      member({ id: 'a', name: 'You' }),
      member({ id: 'b', name: 'Gone', leftAt: '2026-06-01T00:00:00Z' }),
      member({ id: 'c', name: 'Also gone', leftAt: '2026-07-01T00:00:00Z' }),
    ])).toBe('1 member, 2 former.');
  });
});

describe('letting somebody go', () => {
  /*
   * Not a block. A studio knows its own business — but nobody should discover
   * afterwards that the person who left was on next week's wedding.
   */
  it('says nothing when they are carrying nothing', () => {
    expect(sayLeaving(member({ id: 'a', name: 'Emeka' }))).toBeNull();
  });

  it('names the bookings they have not finished', () => {
    expect(sayLeaving(member({ id: 'a', name: 'Emeka', booked: 1 })))
      .toBe('Emeka is on 1 unfinished booking.');
    expect(sayLeaving(member({ id: 'a', name: 'Emeka', booked: 3 })))
      .toBe('Emeka is on 3 unfinished bookings.');
  });
});

describe('what somebody is carrying', () => {
  /* A blank where a count belongs reads as a broken row. */
  it('states the absence rather than leaving a gap', () => {
    expect(sayLoad(member({ id: 'a', name: 'Emeka' }))).toBe('No bookings');
  });

  it('counts one booking as a booking', () => {
    expect(sayLoad(member({ id: 'a', name: 'Emeka', booked: 1 }))).toBe('On 1 booking');
    expect(sayLoad(member({ id: 'a', name: 'Emeka', booked: 4 }))).toBe('On 4 bookings');
  });

  /*
   * The heading on their page counts what is NOT behind them, and the list
   * under it shows exactly that. A count that disagrees with the rows beneath
   * it is worse than no count, which is what this pair of readings is for.
   */
  it('says nothing about earlier work when there is none', () => {
    expect(sayDone(0)).toBeNull();
  });

  it('counts earlier bookings apart from the ones still to come', () => {
    expect(sayDone(1)).toBe('1 earlier booking');
    expect(sayDone(5)).toBe('5 earlier bookings');
  });
});

describe('the profile readings', () => {
  const today = '2026-12-12';

  it('says how long somebody has been here, once there is a duration', () => {
    expect(sayTenure(member({ id: 'a', name: 'Emeka', joinedAt: '2026-11-20T00:00:00Z' }), today)).toBeNull();
    expect(sayTenure(member({ id: 'a', name: 'Emeka', joinedAt: '2026-10-01T00:00:00Z' }), today)).toBe('2 months here');
    expect(sayTenure(member({ id: 'a', name: 'Emeka', joinedAt: '2025-06-01T00:00:00Z' }), today)).toBe('1 year here');
  });

  it('says nothing about tenure for somebody who has left', () => {
    const gone = member({ id: 'a', name: 'Emeka', joinedAt: '2024-01-01T00:00:00Z', leftAt: '2026-01-01T00:00:00Z' });
    expect(sayTenure(gone, today)).toBeNull();
  });

  it('finds the next dated shoot ahead, undated work apart', () => {
    const work = [{ on: '2026-12-01' }, { on: null }, { on: '2026-12-20' }, { on: '2026-12-15' }];
    expect(nextShootOn(work, today)).toBe('2026-12-15');
    expect(nextShootOn([{ on: null }, { on: '2026-01-01' }], today)).toBeNull();
  });

  it('states the date once for a whole day, undated work last', () => {
    const work = [
      { id: 'a', on: '2026-12-13' }, { id: 'b', on: '2026-12-13' },
      { id: 'c', on: '2026-12-14' }, { id: 'd', on: null },
    ];
    const groups = groupWorkByDay(work);
    expect(groups.map((g) => g.on)).toEqual(['2026-12-13', '2026-12-14', null]);
    expect(groups[0].items.map((w) => w.id)).toEqual(['a', 'b']);
    expect(groups[2].items.map((w) => w.id)).toEqual(['d']);
  });
});

describe('employment standing and access', () => {
  it('derives standing from the timestamps', () => {
    expect(employmentStatusOf(member({ id: 'a', name: 'Emeka' }))).toBe('active');
    expect(employmentStatusOf(member({
      id: 'a', name: 'Emeka', suspendedAt: '2026-12-01T00:00:00Z',
    }))).toBe('suspended');
    expect(employmentStatusOf(member({
      id: 'a', name: 'Emeka', leftAt: '2026-12-01T00:00:00Z', suspendedAt: '2026-11-01T00:00:00Z',
    }))).toBe('inactive');
  });

  it('keeps system access apart from the job', () => {
    expect(canManagePeople('owner')).toBe(true);
    expect(canManagePeople('admin')).toBe(true);
    expect(canManagePeople('manager')).toBe(false);
    expect(canRecordAttendance('manager')).toBe(true);
    expect(canRecordAttendance('staff')).toBe(false);
  });
});

describe('the people directory filters', () => {
  const filters = (over: Partial<PeopleFilters> = {}): PeopleFilters => ({
    query: '', departmentId: 'all', positionId: 'all', status: 'all', type: 'all', sort: 'name', ...over,
  });

  const rows = [
    member({
      id: 'a', name: 'Adaeze Okafor', employeeCode: 'EMP-001',
      departments: [{ id: 'd1', name: 'Photography' }],
      positions: [{ id: 'p1', title: 'Photographer', departmentId: 'd1' }],
    }),
    member({ id: 'b', name: 'Bisi Ade', suspendedAt: '2026-12-01T00:00:00Z' }),
    member({ id: 'c', name: 'Chidi Obi', leftAt: '2026-06-01T00:00:00Z', employmentType: 'contract' }),
  ];

  it('finds people by code and department', () => {
    expect(filterPeople(rows, filters({ query: 'emp-001' })).map((m) => m.id)).toEqual(['a']);
    expect(filterPeople(rows, filters({ departmentId: 'd1' })).map((m) => m.id)).toEqual(['a']);
    expect(filterPeople(rows, filters({ departmentId: 'none' })).map((m) => m.id)).toEqual(['b', 'c']);
  });

  it('finds a member through any of their departments and positions', () => {
    const both = member({
      id: 'd', name: 'Dual Role',
      departments: [{ id: 'd1', name: 'Photography' }, { id: 'd2', name: 'Studio' }],
      positions: [
        { id: 'p1', title: 'Photographer', departmentId: 'd1' },
        { id: 'p2', title: 'Receptionist', departmentId: 'd2' },
      ],
    });
    expect(filterPeople([both], filters({ departmentId: 'd2' })).map((m) => m.id)).toEqual(['d']);
    expect(filterPeople([both], filters({ positionId: 'p2' })).map((m) => m.id)).toEqual(['d']);
    expect(filterPeople([both], filters({ departmentId: 'none' }))).toEqual([]);
    expect(filterPeople([both], filters({ query: 'receptionist' })).map((m) => m.id)).toEqual(['d']);
  });

  it('filters by derived status and type', () => {
    expect(filterPeople(rows, filters({ status: 'suspended' })).map((m) => m.id)).toEqual(['b']);
    expect(filterPeople(rows, filters({ type: 'contract' })).map((m) => m.id)).toEqual(['c']);
    expect(applyPeopleFilters(rows, filters({ status: 'active' })).map((m) => m.id)).toEqual(['a']);
  });
});

describe('attendance derivation', () => {
  const week: WorkingWeek = {
    byDay: {
      1: { startTime: '08:00', endTime: '17:00' }, 2: { startTime: '08:00', endTime: '17:00' },
      3: { startTime: '08:00', endTime: '17:00' }, 4: { startTime: '08:00', endTime: '17:00' },
      5: { startTime: '08:00', endTime: '17:00' },
    },
  };
  // Monday 2026-12-07, Tuesday 2026-12-08.
  const base = { week, today: '2026-12-08', recordStatus: null, suspended: false };

  it('a past working day with no record is absent; a Saturday is off', () => {
    expect(deriveDayStanding({ ...base, date: '2026-12-07', nowMinutes: 600 })).toBe('absent');
    expect(deriveDayStanding({ ...base, date: '2026-12-05', nowMinutes: 600 })).toBe('off');
  });

  it('today is not checked in until grace passes, then absent', () => {
    expect(deriveDayStanding({ ...base, date: '2026-12-08', nowMinutes: 490 })).toBe('not-checked-in');
    expect(deriveDayStanding({ ...base, date: '2026-12-08', nowMinutes: 496 })).toBe('absent');
  });

  it('a record stands as recorded, and suspension outranks derivation', () => {
    expect(deriveDayStanding({ ...base, date: '2026-12-07', nowMinutes: 600, recordStatus: 'late' })).toBe('late');
    expect(deriveDayStanding({ ...base, date: '2026-12-07', nowMinutes: 600, suspended: true })).toBe('suspended');
  });

  it('no schedule assigned is its own standing, never a day off', () => {
    const bare = { ...base, week: null };
    expect(deriveDayStanding({ ...bare, date: '2026-12-07', nowMinutes: 600 })).toBe('no-schedule');
    expect(deriveDayStanding({ ...bare, date: '2026-12-05', nowMinutes: 600 })).toBe('no-schedule');
    expect(deriveDayStanding({ ...bare, date: '2026-12-07', nowMinutes: 600, recordStatus: 'present' })).toBe('present');
  });

  it('says a working week the way a studio would', () => {
    expect(sayWorkingDays([1, 2, 3, 4, 5])).toBe('Mon–Fri');
    expect(sayWorkingDays([6])).toBe('Sat');
    expect(sayWorkingDays([1, 2, 4])).toBe('Mon–Tue, Thu');
    expect(sayWorkingDays([5, 6])).toBe('Fri–Sat');
    expect(sayWorkingDays([1, 2, 3, 4, 5, 6, 7])).toBe('Every day');
    expect(saySchedule(week)).toBe('Mon–Fri 08:00–17:00');
    expect(saySchedule({ byDay: {} })).toBe('Studio closed');
    expect(saySchedule(null)).toBeNull();
  });

  it('a monthly summary counts working days only, up to today', () => {
    const summary = monthlySummary({
      week,
      records: [
        { date: '2026-12-07', status: 'present' },
        { date: '2026-12-08', status: 'late' },
      ],
      month: '2026-12',
      employedFrom: '2026-12-01',
      employedTo: null,
      today: '2026-12-08',
      suspended: false,
    });
    // Working days Dec 1-8 2026: Tue-Fri (1-4), Mon-Tue (7-8) = 6; Sat/Sun off.
    expect(summary).toEqual({
      present: 1, late: 1, absent: 4, halfDay: 0, onLeave: 0, recordedWorkingDays: 6,
    });
  });
});
