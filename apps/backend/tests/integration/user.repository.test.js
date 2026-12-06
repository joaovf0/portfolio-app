const path = require('node:path');
const dotenv = require('dotenv');

// Load test environment before importing the repository.
dotenv.config({
    path: path.resolve(__dirname, '../../.env.test'),
    override: true
});

const { after, before, test } = require('node:test');
const { randomUUID } = require('node:crypto');
const assert = require('node:assert/strict');

const pool = require('../../src/config/database');
const userRepository = require('../../src/repositories/user.repository');

let createdEmails = [];

before(async () => {
    const result = await pool.query('SELECT current_database() AS database');

    assert.equal(
        result.rows[0].database,
        'portfolio_test_db',
        'Integration tests must run against the test database'
    );
});

after(async () => {
    try {
        if (createdEmails.length > 0) {
            await pool.query(
                'DELETE FROM users WHERE email = ANY($1::text[])',
                [createdEmails]
            );
        }
    } finally {
        await pool.end();
    }
});


test('should create a user and persist it in the database', async () => {
    const email = `integration-${randomUUID()}@example.com`;

    createdEmails.push(email);

    const userData = {
        name: 'Integration Test User',
        email,
        passwordHash: 'hashed-password',
        role: 'user'
    };

    const createdUser = await userRepository.create(userData);

    assert.ok(createdUser.id);
    assert.equal(createdUser.name, userData.name);
    assert.equal(createdUser.email, userData.email);
    assert.equal(createdUser.role, userData.role);

    assert.ok(createdUser.created_at);
    assert.ok(createdUser.updated_at);

    assert.equal(createdUser.password_hash, undefined);
});

test('should fail to create a user with an existing email', async () => {
    const email = `integration-${randomUUID()}@example.com`;

    createdEmails.push(email);

    const userData = {
        name: 'Integration Test User',
        email,
        passwordHash: 'hashed-password',
        role: 'user'
    };

    await userRepository.create(userData);

    await assert.rejects(
        userRepository.create(userData),
        (error) => {
            assert.equal(error.code, '23505'); // Unique violation error code in PostgreSQL
            return true;
        }
    );
});

test('should retrieve a user by email', async () => {
    const email = `integration-${randomUUID()}@example.com`;

    createdEmails.push(email);

    const userData = {
        name: 'Integration Test User',
        email,
        passwordHash: 'hashed-password',
        role: 'user'
    };

    await userRepository.create(userData);

    const retrievedUser = await userRepository.findByEmail(email);

    assert.ok(retrievedUser);
    assert.equal(retrievedUser.name, userData.name);
    assert.equal(retrievedUser.email, userData.email);
    assert.equal(retrievedUser.role, userData.role);
});

test('should return null when retrieving a non-existent user by email', async () => {
    const nonExistentEmail = `non-existent-${randomUUID()}@example.com`;

    const retrievedUser = await userRepository.findByEmail(nonExistentEmail);

    assert.equal(retrievedUser, null);
});

test('should retrieve all users on descending order', async () => {
    const email1 = `integration-${randomUUID()}@example.com`;
    const email2 = `integration-${randomUUID()}@example.com`;

    createdEmails.push(email1);
    createdEmails.push(email2);

    const userData1 = {
        name: 'Integration Test User 1',
        email: email1,
        passwordHash: 'hashed-password',
        role: 'user'
    };

    const userData2 = {
        name: 'Integration Test User 2',
        email: email2,
        passwordHash: 'hashed-password',
        role: 'user'
    };

    await userRepository.create(userData1);
    await userRepository.create(userData2);

    const allUsers = await userRepository.findAll();
    const testUsers = allUsers.filter((user) =>
        [email1, email2].includes(user.email)
    );

    assert.equal(testUsers.length, 2);

    assert.ok(
        new Date(testUsers[0].created_at) >=
        new Date(testUsers[1].created_at),
        'Users should be ordered by created_at DESC'
    );

    assert.equal('password_hash' in testUsers[0], false);
    assert.equal('password_hash' in testUsers[1], false);

});

test('should reject creation of a user with null name', async () => {
    const email = `integration-${randomUUID()}@example.com`;

    createdEmails.push(email);

    const userData = {
        name: null,
        email,
        passwordHash: 'hashed-password',
        role: 'user'
    };

    await assert.rejects(
        userRepository.create(userData),
        (error) => {
            assert.equal(error.code, '23502'); // Not null violation error code in PostgreSQL
            assert.equal(error.column, 'name');
            return true;
        }
    );
});

test('should reject creation of a user with null email', async () => {
    const userData = {
        name: 'Integration Test User',
        email: null,
        passwordHash: 'hashed-password',
        role: 'user'
    };

    await assert.rejects(
        userRepository.create(userData),
        (error) => {
            assert.equal(error.code, '23502'); // Not null violation error code in PostgreSQL
            assert.equal(error.column, 'email');
            return true;
        }
    );
});

test('should reject creation of a user with null passwordHash', async () => {
    const email = `integration-${randomUUID()}@example.com`;

    createdEmails.push(email);

    const userData = {
        name: 'Integration Test User',
        email,
        passwordHash: null,
        role: 'user'
    };

    await assert.rejects(
        userRepository.create(userData),
        (error) => {
            assert.equal(error.code, '23502'); // Not null violation error code in PostgreSQL
            assert.equal(error.column, 'password_hash');
            return true;
        }
    );
});

test('should reject creation of a user with null role', async () => {
    const email = `integration-${randomUUID()}@example.com`;

    createdEmails.push(email);

    const userData = {
        name: 'Integration Test User',
        email,
        passwordHash: 'hashed-password',
        role: null
    };

    await assert.rejects(
        userRepository.create(userData),
        (error) => {
            assert.equal(error.code, '23502'); // Not null violation error code in PostgreSQL
            assert.equal(error.column, 'role');
            return true;
        }
    );
});

test('should reject creation of a user with name exceeding maximum length', async () => {
    const email = `integration-${randomUUID()}@example.com`;

    createdEmails.push(email);

    const longName = 'A'.repeat(121); // Maximum length for name is 120 characters

    const userData = {
        name: longName,
        email,
        passwordHash: 'hashed-password',
        role: 'user'
    };

    await assert.rejects(
        userRepository.create(userData),
        (error) => {
            assert.equal(error.code, '22001'); // String data right truncation error code in PostgreSQL
            return true;
        }
    );
});

test('should reject creation of a user with email exceeding maximum length', async () => {
    const longEmail = `${'A'.repeat(256)}@example.com`; // Maximum length for email is 255 characters

    const userData = {
        name: 'Integration Test User',
        email: longEmail,
        passwordHash: 'hashed-password',
        role: 'user'
    };

    await assert.rejects(
        userRepository.create(userData),
        (error) => {
            assert.equal(error.code, '22001'); // String data right truncation error code in PostgreSQL
            return true;
        }
    );
});

test('should reject creation of a user with role exceeding maximum length', async () => {
    const email = `integration-${randomUUID()}@example.com`;

    createdEmails.push(email);

    const longRole = 'A'.repeat(21); // Maximum length for role is 20 characters

    const userData = {
        name: 'Integration Test User',
        email,
        passwordHash: 'hashed-password',
        role: longRole
    };

    await assert.rejects(
        userRepository.create(userData),
        (error) => {
            assert.equal(error.code, '22001'); // String data right truncation error code in PostgreSQL
            return true;
        }
    );
});

test('should create user with name at maximum length', async () => {
    const email = `integration-${randomUUID()}@example.com`;

    createdEmails.push(email);

    const maxLengthName = 'A'.repeat(120); // Maximum length for name is 120 characters

    const userData = {
        name: maxLengthName,
        email,
        passwordHash: 'hashed-password',
        role: 'user'
    };

    const createdUser = await userRepository.create(userData);

    assert.ok(createdUser.id);
    assert.equal(createdUser.name, userData.name);
    assert.equal(createdUser.name.length, 120, 'Name should be at maximum length of 120 characters');
    assert.equal(createdUser.email, userData.email);
    assert.equal(createdUser.role, userData.role);
});

test('should create user with email at maximum length', async () => {
    const domain = '@example.com';
    const localPartLength = 'A'.repeat(255 - domain.length); // Maximum length for email is 255 characters
    const maxLengthEmail = `${localPartLength}${domain}`; // Maximum length for email is 255 characters

    createdEmails.push(maxLengthEmail);

    const userData = {
        name: 'Integration Test User',
        email: maxLengthEmail,
        passwordHash: 'hashed-password',
        role: 'user'
    };

    const createdUser = await userRepository.create(userData);

    assert.ok(createdUser.id);
    assert.equal(createdUser.name, userData.name);
    assert.equal(createdUser.email, userData.email);
    assert.equal(createdUser.email.length, 255, 'Email should be at maximum length of 255 characters');
    assert.equal(createdUser.role, userData.role);
});

test('should create user with role at maximum length', async () => {
    const email = `integration-${randomUUID()}@example.com`;

    createdEmails.push(email);

    const maxLengthRole = 'A'.repeat(20); // Maximum length for role is 20 characters

    const userData = {
        name: 'Integration Test User',
        email,
        passwordHash: 'hashed-password',
        role: maxLengthRole
    };

    const createdUser = await userRepository.create(userData);

    assert.ok(createdUser.id);
    assert.equal(createdUser.name, userData.name);
    assert.equal(createdUser.email, userData.email);
    assert.equal(createdUser.role, userData.role);
    assert.equal(createdUser.role.length, 20, 'Role should be at maximum length of 20 characters');
});