var express = require('express');
var router = express.Router();
var path = require('path');
var { dbopen, dbclose } = require('../public/javascripts/dbconnect');

/* GET home page. */
router.get('/', function(req, res, next) {
  res.render('index', { title: 'Home Page' });
});

/* POST login - handle role selection */
router.post('/login', function(req, res, next) {
  const userId = req.body.userId;
  const role = req.body.role;
  
  // Validate ID against selected role before redirecting
  const dbPath = path.join(__dirname, '../public/univdb.sqli');
  const db = dbopen(dbPath);

  function finish(valid) {
    dbclose(db, () => {
      if (valid) {
        res.redirect(`/${role}/${userId}`);
      } else {
        res.render('index', { title: 'Home Page', error: 'Wrong ID or wrong role' });
      }
    });
  }

  if (role === 'student') {
    db.get('SELECT 1 FROM Student WHERE StdSSN = ?', [userId], (err, row) => {
      if (err) return finish(false);
      finish(!!row);
    });
  } else if (role === 'faculty') {
    db.get('SELECT 1 FROM Faculty WHERE FacSSN = ?', [userId], (err, row) => {
      if (err) return finish(false);
      finish(!!row);
    });
  } else if (role === 'registrar') {
    // Registrar has no strict ID validation in DB; accept any non-empty ID
    finish(!!userId);
  } else {
    finish(false);
  }
});

/* GET student page */
router.get('/student/:id', function(req, res, next) {
  req.app.locals.studentId = req.params.id;
  getEnrolledCourses(req, res, next);
});

/*
 * Query for courses the student has already enrolled in (all terms).
 * Store in req.app.locals.enrolledCourses and call getUpcomingCourses next.
 */
function getEnrolledCourses(req, res, next) {
  const dbPath = path.join(__dirname, '../public/univdb.sqli');
  req.app.locals.db = dbopen(dbPath);
  
  // First get student name
  let nameSql = 'SELECT StdFirstName, StdLastName FROM Student WHERE StdSSN = ?';
  req.app.locals.db.get(nameSql, [req.app.locals.studentId], (err, row) => {
    if (err) throw err;
    req.app.locals.studentName = row ? row.StdFirstName + ' ' + row.StdLastName : 'Unknown';
    
    let sql = `
      SELECT 
        c.CourseNo,
        o.OffTerm,
        o.OffYear,
        f.FacFirstName || ' ' || f.FacLastName AS instructor_name,
        e.EnrGrade
      FROM Enrollment e
      JOIN Offering o ON e.OfferNo = o.OfferNo
      JOIN Course c ON o.CourseNo = c.CourseNo
      LEFT JOIN Faculty f ON o.FacSSN = f.FacSSN
      WHERE e.StdSSN = ?
      ORDER BY o.OffYear DESC, o.OffTerm DESC
    `;
  
    req.app.locals.db.all(sql, [req.app.locals.studentId], (err, rows) => {
      if (err) {
        throw err;
      }
      req.app.locals.enrolledCourses = rows;
      getUpcomingCourses(req, res, next);
    });
  });
}

/*
 * Query for courses offered in Winter 2026.
 * Store in req.app.locals.upcomingCourses and call renderStudentPage next.
 */
function getUpcomingCourses(req, res, next) {
  let sql = `
    SELECT 
      o.OfferNo,
      c.CourseNo,
      c.CrsDesc,
      c.CrsUnits,
      f.FacFirstName || ' ' || f.FacLastName AS instructor_name,
      CASE WHEN e.StdSSN IS NOT NULL THEN 1 ELSE 0 END AS is_enrolled
    FROM Offering o
    JOIN Course c ON o.CourseNo = c.CourseNo
    LEFT JOIN Faculty f ON o.FacSSN = f.FacSSN
    LEFT JOIN Enrollment e ON o.OfferNo = e.OfferNo AND e.StdSSN = ?
    WHERE UPPER(o.OffTerm) = 'WINTER' AND o.OffYear = 2026
    ORDER BY c.CourseNo
  `;
  
  req.app.locals.db.all(sql, [req.app.locals.studentId], (err, rows) => {
    if (err) {
      throw err;
    }
    req.app.locals.upcomingCourses = rows;
    renderStudentPage(req, res, next);
  });
}

/*
 * Render the student page with all collected data.
 */
function renderStudentPage(req, res, next) {
  dbclose(req.app.locals.db, () => {
    res.render('student', {
      title: 'Student Page',
      userId: req.app.locals.studentId,
      userName: req.app.locals.studentName,
      enrolledCourses: req.app.locals.enrolledCourses,
      upcomingCourses: req.app.locals.upcomingCourses
    });
  });
}

/* GET faculty page */
router.get('/faculty/:id', function(req, res, next) {
  req.app.locals.facultyId = req.params.id;
  getFacultyOfferings(req, res, next);
});

/*
 * Query for offerings taught by this instructor.
 * Store in req.app.locals.offerings and call renderFacultyPage next.
 */
function getFacultyOfferings(req, res, next) {
  const dbPath = path.join(__dirname, '../public/univdb.sqli');
  req.app.locals.db = dbopen(dbPath);
  
  // First get faculty name
  let nameSql = 'SELECT FacFirstName, FacLastName FROM Faculty WHERE FacSSN = ?';
  req.app.locals.db.get(nameSql, [req.app.locals.facultyId], (err, row) => {
    if (err) throw err;
    req.app.locals.facultyName = row ? row.FacFirstName + ' ' + row.FacLastName : 'Unknown';
    
    let sql = `
      SELECT 
        o.OfferNo,
        c.CourseNo,
        o.OffTerm,
        o.OffYear
      FROM Offering o
      JOIN Course c ON o.CourseNo = c.CourseNo
      WHERE o.FacSSN = ?
      ORDER BY o.OffYear DESC, o.OffTerm DESC
    `;
  
    req.app.locals.db.all(sql, [req.app.locals.facultyId], (err, rows) => {
      if (err) {
        throw err;
      }
      req.app.locals.offeringList = rows;
      renderFacultyPage(req, res, next);
    });
  });
}

/*
 * Render the faculty page with all collected data.
 */
function renderFacultyPage(req, res, next) {
  dbclose(req.app.locals.db, () => {
    res.render('faculty', {
      userId: req.app.locals.facultyId,
      userName: req.app.locals.facultyName,
      offeringList: req.app.locals.offeringList
    });
  });
}

/* GET registrar page */
router.get('/registrar/:id', function(req, res, next) {
  req.app.locals.registrarId = req.params.id;
  getRegistrarOfferings(req, res, next);
});

/*
 * Query for offerings scheduled for Winter 2026.
 * Store in req.app.locals.offerings and call getRegistrarCourses next.
 */
function getRegistrarOfferings(req, res, next) {
  const dbPath = path.join(__dirname, '../public/univdb.sqli');
  req.app.locals.db = dbopen(dbPath);
  
  let sql = `
    SELECT 
      o.OfferNo,
      c.CourseNo,
      c.CrsDesc,
      c.CrsUnits,
      o.OffLocation,
      o.OffTime,
      o.OffDays,
      f.FacFirstName || ' ' || f.FacLastName AS instructor_name,
      f.FacSSN AS instructor_ssn
    FROM Offering o
    JOIN Course c ON o.CourseNo = c.CourseNo
    LEFT JOIN Faculty f ON o.FacSSN = f.FacSSN
    WHERE UPPER(o.OffTerm) = 'WINTER' AND o.OffYear = 2026
    ORDER BY c.CourseNo
  `;
  
  req.app.locals.db.all(sql, [], (err, rows) => {
    if (err) {
      throw err;
    }
    req.app.locals.offerings = rows;
    getRegistrarCourses(req, res, next);
  });
}

/*
 * Query for all courses.
 * Store in req.app.locals.courses and call renderRegistrarPage next.
 */
function getRegistrarCourses(req, res, next) {
  let sql = `
    SELECT 
      CourseNo,
      CrsDesc,
      CrsUnits
    FROM Course
    ORDER BY CourseNo
  `;
  
  req.app.locals.db.all(sql, [], (err, rows) => {
    if (err) {
      throw err;
    }
    req.app.locals.courses = rows;
    getFacultyList(req, res, next);
  });
}

function getFacultyList(req, res, next) {
  let sql = `
    SELECT FacSSN, FacFirstName || ' ' || FacLastName AS name
    FROM Faculty
    ORDER BY FacLastName, FacFirstName
  `;
  
  req.app.locals.db.all(sql, [], (err, rows) => {
    if (err) {
      throw err;
    }
    req.app.locals.facultyList = rows;
    renderRegistrarPage(req, res, next);
  });
}

/*
 * Render the registrar page with all collected data.
 */
function renderRegistrarPage(req, res, next) {
  dbclose(req.app.locals.db, () => {
    res.render('registrar', {
      title: 'Registrar Portal',
      userId: req.app.locals.registrarId,
      userName: 'Registrar',
      offerings: req.app.locals.offerings,
      courses: req.app.locals.courses,
      facultyList: req.app.locals.facultyList
    });
  });
}

/*
 * Faculty: Get offering details for grade editing.
 */
function getOfferingDetails(req, res, next) {
  const dbPath = path.join(__dirname, '../public/univdb.sqli');
  req.app.locals.db = dbopen(dbPath);
  
  let sql = `
    SELECT o.OfferNo, c.CourseNo, o.OffTerm, o.OffYear
    FROM Offering o
    JOIN Course c ON o.CourseNo = c.CourseNo
    WHERE o.OfferNo = ?
  `;
  
  req.app.locals.db.get(sql, [req.app.locals.selectedOfferNo], (err, row) => {
    if (err) throw err;
    req.app.locals.offeringDetails = row;
    getEnrolledStudents(req, res, next);
  });
}

/*
 * Faculty: Get students enrolled in selected offering.
 */
function getEnrolledStudents(req, res, next) {
  let sql = `
    SELECT s.StdSSN, s.StdFirstName, s.StdLastName, e.EnrGrade
    FROM Enrollment e
    JOIN Student s ON e.StdSSN = s.StdSSN
    WHERE e.OfferNo = ?
    ORDER BY s.StdLastName, s.StdFirstName
  `;
  
  req.app.locals.db.all(sql, [req.app.locals.selectedOfferNo], (err, rows) => {
    if (err) throw err;
    req.app.locals.enrolledStudents = rows;
    renderEditGradesPage(req, res, next);
  });
}

/*
 * Faculty: Render the edit grades page.
 */
function renderEditGradesPage(req, res, next) {
  dbclose(req.app.locals.db, () => {
    res.render('edit-grades', {
      facultyId: req.app.locals.facultyId,
      offering: req.app.locals.offeringDetails,
      students: req.app.locals.enrolledStudents
    });
  });
}

/*
 * Registrar: Get offering details for editing.
 */
function getOfferingForEdit(req, res, next) {
  const dbPath = path.join(__dirname, '../public/univdb.sqli');
  req.app.locals.db = dbopen(dbPath);
  
  let sql = `
    SELECT o.OfferNo, o.CourseNo, o.FacSSN, o.OffLocation, o.OffTime, o.OffDays, c.CrsDesc, c.CrsUnits
    FROM Offering o
    JOIN Course c ON o.CourseNo = c.CourseNo
    WHERE o.OfferNo = ?
  `;
  
  req.app.locals.db.get(sql, [req.app.locals.editOfferNo], (err, row) => {
    if (err) throw err;
    req.app.locals.offeringToEdit = row;
    getFacultyListForEdit(req, res, next);
  });
}

function getFacultyListForEdit(req, res, next) {
  let sql = `
    SELECT FacSSN, FacFirstName || ' ' || FacLastName AS name
    FROM Faculty
    ORDER BY FacLastName, FacFirstName
  `;
  req.app.locals.db.all(sql, [], (err, rows) => {
    if (err) throw err;
    req.app.locals.facultyList = rows;
    renderEditOfferingPage(req, res, next);
  });
}

/*
 * Registrar: Render the edit offering page.
 */
function renderEditOfferingPage(req, res, next) {
  dbclose(req.app.locals.db, () => {
    res.render('edit-offering', {
      registrarId: req.app.locals.registrarId,
      offering: req.app.locals.offeringToEdit,
      facultyList: req.app.locals.facultyList
    });
  });
}

// Faculty: Select offering to edit grades
router.post('/faculty/select-offering', function(req, res, next) {
  req.app.locals.facultyId = req.body.facultyId;
  req.app.locals.selectedOfferNo = req.body.selectedOffering;
  getOfferingDetails(req, res, next);
});

// Faculty: Update grades
router.post('/faculty/update-grades', function(req, res, next) {
  const facultyId = req.body.facultyId;
  const offerNo = req.body.offerNo;
  const dbPath = path.join(__dirname, '../public/univdb.sqli');
  const db = dbopen(dbPath);
  
  let updates = [];
  for (let key in req.body) {
    if (key.startsWith('grade_')) {
      const stdSSN = key.substring(6);
      const newGrade = req.body[key].trim();
      if (newGrade) {
        updates.push({ stdSSN, grade: newGrade });
      }
    }
  }
  
  let completed = 0;
  if (updates.length === 0) {
    dbclose(db, () => {
      res.redirect('/faculty/' + facultyId);
    });
    return;
  }
  
  updates.forEach(update => {
    let sql = 'UPDATE Enrollment SET EnrGrade = ? WHERE OfferNo = ? AND StdSSN = ?';
    db.run(sql, [update.grade, offerNo, update.stdSSN], (err) => {
      if (err) throw err;
      completed++;
      if (completed === updates.length) {
        dbclose(db, () => {
          res.redirect('/faculty/' + facultyId);
        });
      }
    });
  });
});

// Registrar: Add new offering
router.post('/registrar/add-offering', function(req, res, next) {
  const registrarId = req.body.registrarId;
  const dbPath = path.join(__dirname, '../public/univdb.sqli');
  const db = dbopen(dbPath);
  const desiredOfferNo = parseInt(req.body.offerNo, 10);
  const courseNo = req.body.courseNo;
  const facSSN = req.body.facSSN || null;
  const location = req.body.location || null;
  const offTime = req.body.offTime || null;
  const offDays = req.body.offDays || null;
  
  if (!desiredOfferNo || Number.isNaN(desiredOfferNo)) {
    dbclose(db, () => res.redirect('/registrar/' + registrarId));
    return;
  }

  // Ensure course exists; if not, fail fast
  let checkCourseSql = 'SELECT CourseNo FROM Course WHERE CourseNo = ?';
  db.get(checkCourseSql, [courseNo], (err, row) => {
    if (err) {
      dbclose(db, () => res.redirect('/registrar/' + registrarId));
      return;
    }
    if (!row) {
      // No automatic course creation; redirect
      dbclose(db, () => res.redirect('/registrar/' + registrarId));
      return;
    }

    // Check if OfferNo already used
    db.get('SELECT 1 FROM Offering WHERE OfferNo = ?', [desiredOfferNo], (err2, exists) => {
      if (err2 || exists) {
        dbclose(db, () => res.redirect('/registrar/' + registrarId));
        return;
      }

      let sql = `
        INSERT INTO Offering (OfferNo, CourseNo, OffTerm, OffYear, FacSSN, OffLocation, OffTime, OffDays)
        VALUES (?, ?, 'WINTER', 2026, ?, ?, ?, ?)
      `;
      
      db.run(sql, [
        desiredOfferNo,
        courseNo,
        facSSN,
        location,
        offTime,
        offDays
      ], (err3) => {
        dbclose(db, () => {
          res.redirect('/registrar/' + registrarId);
        });
      });
    });
  });
});

// Registrar: Cancel offering
router.post('/registrar/cancel-offering', function(req, res, next) {
  const registrarId = req.body.registrarId;
  const offerNo = req.body.offerNo;
  const dbPath = path.join(__dirname, '../public/univdb.sqli');
  const db = dbopen(dbPath);
  
  let sql = 'DELETE FROM Offering WHERE OfferNo = ?';
  
  db.run(sql, [offerNo], (err) => {
    if (err) throw err;
    dbclose(db, () => {
      res.redirect('/registrar/' + registrarId);
    });
  });
});

// Registrar: Edit offering (show form)
router.post('/registrar/edit-offering', function(req, res, next) {
  req.app.locals.registrarId = req.body.registrarId;
  req.app.locals.editOfferNo = req.body.offerNo;
  getOfferingForEdit(req, res, next);
});

// Registrar: Update offering
router.post('/registrar/update-offering', function(req, res, next) {
  const registrarId = req.body.registrarId;
  const offerNo = req.body.offerNo;
  const dbPath = path.join(__dirname, '../public/univdb.sqli');
  const db = dbopen(dbPath);
  
  let updateOfferingSql = `
    UPDATE Offering 
    SET FacSSN = ?, OffLocation = ?, OffTime = ?, OffDays = ?
    WHERE OfferNo = ?
  `;

  db.run(updateOfferingSql, [
    req.body.facSSN || null,
    req.body.location || null,
    req.body.offTime || null,
    req.body.offDays || null,
    offerNo
  ], (err) => {
    if (err) throw err;
    dbclose(db, () => {
      res.redirect('/registrar/' + registrarId);
    });
  });
});

// Registrar: Add new course
router.post('/registrar/add-course', function(req, res, next) {
  const registrarId = req.body.registrarId;
  const dbPath = path.join(__dirname, '../public/univdb.sqli');
  const db = dbopen(dbPath);

  // Insert into Course; optional facSSN will be used to auto-create a Winter 2025 offering if provided
  let insertCourseSql = `
    INSERT INTO Course (CourseNo, CrsDesc, CrsUnits)
    VALUES (?, ?, ?)
  `;

  db.run(insertCourseSql, [
    req.body.courseNo,
    req.body.crsDesc,
    parseInt(req.body.crsUnits, 10)
  ], (err) => {
    if (err) {
      // If duplicate or error, just redirect back for simplicity
      dbclose(db, () => {
        res.redirect('/registrar/' + registrarId);
      });
      return;
    }

    // If an instructor SSN was provided, create an offering for Winter 2025
    const facSSN = (req.body.facSSN || '').trim();
    if (facSSN) {
      let insertOfferingSql = `
        INSERT INTO Offering (CourseNo, OffTerm, OffYear, FacSSN, OffLocation, OffTime, OffDays)
        VALUES (?, 'Winter', 2025, ?, NULL, NULL, NULL)
      `;
      db.run(insertOfferingSql, [req.body.courseNo, facSSN], (err2) => {
        // Ignore offering errors; continue
        dbclose(db, () => {
          res.redirect('/registrar/' + registrarId);
        });
      });
    } else {
      dbclose(db, () => {
        res.redirect('/registrar/' + registrarId);
      });
    }
  });
});

// Registrar: Update existing course
router.post('/registrar/update-course', function(req, res, next) {
  const registrarId = req.body.registrarId;
  const originalCourseNo = req.body.originalCourseNo;
  const newCourseNo = req.body.courseNo;
  const crsDesc = req.body.crsDesc;
  const crsUnits = parseInt(req.body.crsUnits, 10);
  const dbPath = path.join(__dirname, '../public/univdb.sqli');
  const db = dbopen(dbPath);

  // Update course details; if course number changes, we update Course table only (simple approach)
  let sql = `
    UPDATE Course
    SET CourseNo = ?, CrsDesc = ?, CrsUnits = ?
    WHERE CourseNo = ?
  `;

  db.run(sql, [newCourseNo, crsDesc, crsUnits, originalCourseNo], (err) => {
    dbclose(db, () => {
      res.redirect('/registrar/' + registrarId);
    });
  });
});

// Student: Enroll in a course
router.post('/student/enroll', function(req, res, next) {
  const studentId = req.body.studentId;
  const offerNo = req.body.offerNo;
  const dbPath = path.join(__dirname, '../public/univdb.sqli');
  const db = dbopen(dbPath);
  
  // Check if already enrolled
  let checkSql = 'SELECT * FROM Enrollment WHERE OfferNo = ? AND StdSSN = ?';
  db.get(checkSql, [offerNo, studentId], (err, row) => {
    if (err) throw err;
    
    if (row) {
      // Already enrolled
      dbclose(db, () => {
        res.redirect('/student/' + studentId);
      });
    } else {
      // Enroll the student
      let insertSql = 'INSERT INTO Enrollment (OfferNo, StdSSN, EnrGrade) VALUES (?, ?, NULL)';
      db.run(insertSql, [offerNo, studentId], (err) => {
        if (err) throw err;
        dbclose(db, () => {
          res.redirect('/student/' + studentId);
        });
      });
    }
  });
});

// Student: Drop a course
router.post('/student/drop', function(req, res, next) {
  const studentId = req.body.studentId;
  const offerNo = req.body.offerNo;
  const dbPath = path.join(__dirname, '../public/univdb.sqli');
  const db = dbopen(dbPath);
  
  let sql = 'DELETE FROM Enrollment WHERE OfferNo = ? AND StdSSN = ?';
  
  db.run(sql, [offerNo, studentId], (err) => {
    if (err) throw err;
    dbclose(db, () => {
      res.redirect('/student/' + studentId);
    });
  });
});

module.exports = router;
