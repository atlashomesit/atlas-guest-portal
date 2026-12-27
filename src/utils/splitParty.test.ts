import { describe, expect, it } from 'vitest';
import { splitDormBeds, splitPartyAcrossRooms } from './splitParty';

describe('GCP-053 one party shared over several rooms', () => {
  it('1 guest in one room', () => {
    expect(splitPartyAcrossRooms(1, [4])).toEqual([1]);
  });

  it('1 guest in two rooms still puts one in each', () => {
    expect(splitPartyAcrossRooms(1, [4, 4])).toEqual([1, 1]);
  });

  it('6 in two rooms for 4 is 3 and 3', () => {
    expect(splitPartyAcrossRooms(6, [4, 4])).toEqual([3, 3]);
  });

  it('5 is 3 and 2: the extra guest goes to the room the guest started from', () => {
    expect(splitPartyAcrossRooms(5, [4, 4])).toEqual([3, 2]);
  });

  it('the largest party fills both rooms', () => {
    expect(splitPartyAcrossRooms(8, [4, 4])).toEqual([4, 4]);
  });

  it('a party the rooms cannot hold is refused', () => {
    expect(splitPartyAcrossRooms(9, [4, 4])).toBeNull();
  });

  it('never puts a room over its limit', () => {
    expect(splitPartyAcrossRooms(7, [2, 6])).toEqual([2, 5]);
  });

  it('a room that takes nobody cannot be booked', () => {
    expect(splitPartyAcrossRooms(2, [4, 0])).toBeNull();
  });
});

describe('GCP-053 dorm beds', () => {
  it('keeps the bed split: the dorm the guest started from is filled first', () => {
    expect(splitDormBeds(7, 4, [6])).toEqual([3]);
  });

  it('a second dorm chosen when everyone already has a bed gets 1 bed, not all of them', () => {
    expect(splitDormBeds(2, 2, [6])).toEqual([1]);
    expect(splitDormBeds(7, 4, [6, 6])).toEqual([3, 1]);
  });
});
