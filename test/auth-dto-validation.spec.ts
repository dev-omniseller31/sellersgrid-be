import { validate } from 'class-validator';
import { RegisterDto } from '../src/modules/auth/dto/register.dto';
import { ResetPasswordDto } from '../src/modules/auth/dto/reset-password.dto';

function asDto<T>(constructor: new () => T, payload: Record<string, unknown>): T {
  return Object.assign(new constructor(), payload);
}
const base = {
  firstName:'TestUser',lastName:'TestUser',
  email:'testuser@example.com',password:'ExampleLongPassword!42',
};

describe('SellersGrid QA: registration validation', () => {
  it('accepts a strong password', async () => {
    expect(await validate(asDto(RegisterDto,base))).toHaveLength(0);
  });
  it('rejects short password with clear message', async () => {
    const errors=await validate(asDto(RegisterDto,{...base,password:'Short!1'}));
    expect(JSON.stringify(errors)).toContain('at least 12');
  });
  it('rejects letters-only passwords', async () => {
    const errors=await validate(asDto(RegisterDto,{...base,password:'alphabetletters'}));
    expect(JSON.stringify(errors)).toContain('number');
    expect(JSON.stringify(errors)).toContain('special character');
  });
  it('rejects numbers-only passwords regardless of length', async () => {
    const errors=await validate(asDto(RegisterDto,{...base,password:'1234567890123456'}));
    expect(JSON.stringify(errors)).toContain('letter');
    expect(JSON.stringify(errors)).toContain('special character');
  });
  it('rejects embedded and trailing whitespace', async () => {
    for(const password of ['Abc123!Abc123 ','Abc 123!Abc123']){
      const errors=await validate(asDto(RegisterDto,{...base,password}));
      expect(JSON.stringify(errors)).toContain('whitespace');
    }
  });
  it('rejects a malformed email', async () => {
    const errors=await validate(asDto(RegisterDto,{...base,email:'not an email'}));
    expect(JSON.stringify(errors)).toContain('email');
  });
  it('requires consent for redesigned registration payload',async()=>{
    const errors=await validate(asDto(RegisterDto,{
      fullName:'Abhay Sharma',businessName:'ABC Retail',
      email:'abhay@abcretail.in',password:'ExampleLongPassword!42',
      mobileE164:'+919876543210',
    }));
    expect(JSON.stringify(errors)).toContain('Terms of Service');
  });
});

describe('SellersGrid QA: reset-password validation',()=>{
  const reset={token:'a'.repeat(64),newPassword:'ExampleLongPassword!42',confirmPassword:'ExampleLongPassword!42'};
  it('rejects whitespace on reset',async()=>{
    const errors=await validate(asDto(ResetPasswordDto,{...reset,newPassword:'ExampleLongPassword!42 '}));
    expect(JSON.stringify(errors)).toContain('whitespace');
  });
  it('rejects numbers-only on reset',async()=>{
    const errors=await validate(asDto(ResetPasswordDto,{...reset,newPassword:'1234567890123456'}));
    expect(JSON.stringify(errors)).toContain('letter');
  });
});
