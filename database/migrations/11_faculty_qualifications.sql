-- Published degree records for the project roster. Existing qualifications are preserved.
WITH evidence(full_name, qualification, source_url) AS (
    VALUES
        ('Adnan Karamat', 'MS, COMSATS University Islamabad (2024)', 'https://cust.edu.pk/our_team/mr-adnan-karamat/'),
        ('Ahsan Illahi', 'PhD in Electromagnetics, Quaid-i-Azam University', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=2578'),
        ('Ali Zaman', 'PhD in High Energy Particle Physics', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=31874'),
        ('Armaghan Mohsin', 'MS in Computer Engineering, CASE Islamabad', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=4557'),
        ('Asma Bibi', 'MS in Electrical and Computer Engineering, COMSATS Institute of Information Technology, Abbottabad', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=4192'),
        ('Ayesha Farooq', 'PhD, University of Trieste', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=2610'),
        ('Fawad Ali', 'PhD in Pure Mathematics, Xi’an Jiaotong University', 'https://ww2.comsats.edu.pk/faculty/FacultyCVs/05_12_2023_10_32_03_9983821.pdf#page=1'),
        ('Hira Khan', 'BS in Electronics, COMSATS Institute of Information Technology, Islamabad', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=2599'),
        ('Lubna Tabassum', 'PhD, University of Camerino', 'https://ww2.comsats.edu.pk/ro/Prospectus/GR_Prospectus/GRProspectus2013-14.pdf#page=96'),
        ('Lubna Waqar', 'MPhil in Statistics, Allama Iqbal Open University', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=495'),
        ('Muhammad Ali', 'MEng in Electronics Engineering, Queen Mary University of London', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=4103'),
        ('Muhammad Bilal', 'BS, COMSATS Institute of Information Technology, Islamabad', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=13714'),
        ('Muhammad Usman Yaseen', 'PhD, University of Derby', 'https://www.sciopen.com/local/article_pdf/10.26599/BDMA.2023.9020039.pdf#page=28'),
        ('Muhammad Zeeshan Saeed', 'MSc in Electrical Engineering, University of Glasgow', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=20797'),
        ('Rasool Bukhsh', 'PhD in Computer Science, COMSATS University Islamabad', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=30756'),
        ('Rehan Javed', 'BS in Electronics', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=585'),
        ('Sadan Ali', 'BS, National University of Modern Languages', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=27532'),
        ('Samia Aslam', 'PhD', 'https://www.researchgate.net/profile/Samia-Aslam'),
        ('Saqib Irfan', 'MS in Electrical Engineering, COMSATS Institute of Information Technology, Islamabad', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=3224'),
        ('Sheneela Naz', 'PhD in Computer Science, Capital University of Science & Technology', 'https://cust.edu.pk/static/uploads/2020/02/99_PhD-Thesis-Sheneela-Naz.pdf#page=7'),
        ('Waheed ur Rehman', 'Master’s degree in Electrical Power Engineering, UET Peshawar', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=30831'),
        ('Waqas Ali', 'MSc, University of Engineering and Technology, Taxila', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=33097'),
        ('Zahid Ahmad', 'PhD in General Relativity, University of the Punjab', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=28704'),
        ('Zainab Perveen', 'MS in Economics, NUST Business School', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=10365'),
        ('Zainab Sadiq', 'MPhil in Islamic Studies, International Islamic University Islamabad', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=2208'),
        ('Zarqa Zahid', 'MPhil', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=27400'),
        ('Zobia Rehman', 'PhD, Lucian Blaga University of Sibiu', 'https://islamabad.comsats.edu.pk/NEFiles/prospectus/UndergraduateProspectus2017-18.pdf#page=65')
)
UPDATE teachers t
SET qualification = e.qualification, qualification_source = e.source_url
FROM evidence e
WHERE t.full_name = e.full_name AND NOT t.is_placeholder
  AND NULLIF(btrim(t.qualification), '') IS NULL;

-- Directory roles or public professional profiles associated with the same instructor.
-- Do not change home departments, teaching eligibility, assignments, or timetable drafts.
WITH evidence(full_name, designation, source_url) AS (
    VALUES
        ('Adnan Karamat', 'Lecturer', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=35094'),
        ('Ahsan Illahi', 'Tenured Professor', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=2578'),
        ('Ali Zaman', 'Assistant Professor', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=31874'),
        ('Armaghan Mohsin', 'Lecturer', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=4557'),
        ('Asma Bibi', 'Lecturer', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=4192'),
        ('Asma Khalid Butt', 'Lecturer', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=39340'),
        ('Ayesha Farooq', 'Assistant Professor', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=2610'),
        ('Ayesha Hussain', 'Lecturer', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=34348'),
        ('Aziz ul Haq', 'Lecturer', 'https://pk.linkedin.com/in/muahmmad-aziz-ul-haq-ee103127'),
        ('Bilal Ashraf', 'Tenured Professor', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=30688'),
        ('Farah Saeed', 'Lecturer', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=34340'),
        ('Farhad Ali', 'Assistant Manager', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=33030'),
        ('Fawad Ali', 'Assistant Professor', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=33066'),
        ('Hafiza Sundus Farooq', 'Lecturer', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=33068'),
        ('Haseeb ur Rehman', 'Lecturer', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=34345'),
        ('Hilal Jan', 'Lecturer', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=25931'),
        ('Hira Khan', 'Lecturer', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=2599'),
        ('Lailma Javed', 'Lecturer', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=24262'),
        ('Lubna Waqar', 'Lecturer', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=495'),
        ('Maham Mansoor', 'Research Associate', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=25482'),
        ('Maria Khan', 'Assistant Professor', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=25901'),
        ('Mehak', 'Lecturer', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=32924'),
        ('Mehwish Mushtaq', 'Research Associate', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=25903'),
        ('Moneeza Batool', 'Lecturer', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=27556'),
        ('Muhammad Ali', 'Assistant Professor', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=4103'),
        ('Muhammad Bilal', 'Lecturer', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=13714'),
        ('Muhammad Haris', 'Lecturer', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=33096'),
        ('Muhammad Usman Yaseen', 'Associate Professor', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=30746'),
        ('Muhammad Zeeshan Saeed', 'Lecturer', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=20797'),
        ('Nadia Wajid', 'Assistant Professor', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=499'),
        ('Qasim Malik', 'Lecturer', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=25939'),
        ('Rasool Bukhsh', 'Assistant Professor', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=30756'),
        ('Rehan Javed', 'Lecturer', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=585'),
        ('Sadan Ali', 'Assistant Manager', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=27532'),
        ('Saif Ullah Ijaz', 'Lecturer', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=19059'),
        ('Samia Aslam', 'Assistant Professor', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=30052'),
        ('Sana Adeel', 'Lecturer', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=33171'),
        ('Sana Nasir', 'Lecturer', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=25933'),
        ('Saqib Irfan', 'Lecturer', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=3224'),
        ('Shafaq Rasheed', 'Lecturer', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=39339'),
        ('Sheneela Naz', 'Tenured Associate Professor', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=34275'),
        ('Umar Sheraz', 'Senior Research Officer', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=34338'),
        ('Waheed ur Rehman', 'Lecturer', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=30831'),
        ('Walia Fatima', 'Lecturer', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=34880'),
        ('Waqas Ali', 'Lecturer', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=33097'),
        ('Yasir Munir', 'Lecturer', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=34363'),
        ('Zahid Ahmad', 'Tenured Professor', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=28704'),
        ('Zahid Anwar', 'Lecturer', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=33099'),
        ('Zahida Walayat', 'Research Associate', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=27521'),
        ('Zainab Perveen', 'Lecturer', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=10365'),
        ('Zainab Sadiq', 'Associate Professor', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=2208'),
        ('Zarqa Zahid', 'Assistant Professor', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=27400'),
        ('Zobia Rehman', 'Tenured Associate Professor', 'https://ww2.comsats.edu.pk/faculty/FacultyDetails.aspx?Uid=25923')
)
UPDATE teachers t
SET designation = e.designation, designation_source = e.source_url
FROM evidence e
WHERE t.full_name = e.full_name AND NOT t.is_placeholder
  AND (t.designation_source IS NULL OR t.designation_source = 'COMSATS faculty A-Z page (name match; verify)');
