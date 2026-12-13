import { expect, test } from 'bun:test';
import { educationIdentityFields, parseJourneyPassport } from './passport';
const today = new Date(2026, 11, 13);
const passport = { number: 'A1234567', issueDate: '2020-01-01', expiry: '2030-01-01', category: 'ECR' };
test('Class 10 education cannot overwrite ECR or ECNR declarations', () => {
  for (const tenth of [true, false]) {
    expect({ ecr_category: 'ECR', ...educationIdentityFields(tenth) }).toEqual({ ecr_category: 'ECR', tenth_pass_confirmed: tenth });
    expect({ ecr_category: 'ECNR', ...educationIdentityFields(tenth) }.ecr_category).toBe('ECNR');
  }
});
test('KYC passport data accepts no PAN and preserves explicitly selected ECR', () => {
  expect(parseJourneyPassport(passport, true, today)).toEqual({passportNumber:'A1234567',passportIssueDate:'2020-01-01',passportExpiry:'2030-01-01',ecrCategory:'ECR',ecrStatus:'required',hasPassport:true});
});
test('ECNR is explicitly selected, not calculated from education', () => {
  expect(parseJourneyPassport({...passport,category:'ECNR'},true,today).ecrStatus).toBe('not_required');
  expect(() => parseJourneyPassport({...passport,category:''},true,today)).toThrow('Select passport category');
});
test('passport issue date cannot be future or invalid', () => {
  expect(() => parseJourneyPassport({...passport,issueDate:'2026-12-14'},true,today)).toThrow('future');
  expect(() => parseJourneyPassport({...passport,issueDate:'invalid'},true,today)).toThrow('issue date');
  expect(() => parseJourneyPassport({...passport,issueDate:'2020-02-30'},true,today)).toThrow('issue date');
});
test('expiry must follow issue date', () => {
  expect(() => parseJourneyPassport({...passport,expiry:'2030-01-01',issueDate:'2030-01-01'},true,new Date(2030,0,1))).toThrow();
});
test('existing six month minimum expiry is retained', () => {
  expect(() => parseJourneyPassport({...passport,expiry:'2027-06-12'},true,today)).toThrow('6 months');
  expect(parseJourneyPassport({...passport,expiry:'2027-06-13'},true,today).hasPassport).toBe(true);
});
test('passport remains optional before the existing required stage', () => {
  const empty = {number:'',issueDate:'',expiry:'',category:''};
  expect(parseJourneyPassport(empty,false,today).hasPassport).toBe(false);
  expect(() => parseJourneyPassport(empty,true,today)).toThrow('passport number');
});
