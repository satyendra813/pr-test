import React, { useState, useEffect } from "react";
import {
	Container,
	Row,
	Col,
	Card,
	Button,
	Form,
	Modal,
	ProgressBar,
	Alert,
	Badge,
	Spinner,
} from "react-bootstrap";
import axios from "axios";
import toast from "react-hot-toast";
import {
	Play,
	Clock,
	CheckCircle,
	XCircle,
	Award,
	Target,
	BarChart3,
	RefreshCw,
	Plus,
	Trash2,
	Eye,
	Calendar,
	TrendingUp,
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";

const Quiz = () => {
	const [quizzes, setQuizzes] = useState([]);
	const [notes, setNotes] = useState([]);
	const [decks, setDecks] = useState([]);
	const [quizHistory, setQuizHistory] = useState([]);
	const [loading, setLoading] = useState(true);
	const [showGenerateModal, setShowGenerateModal] = useState(false);
	const [showQuizModal, setShowQuizModal] = useState(false);
	const [showResultsModal, setShowResultsModal] = useState(false);
	const [showHistoryModal, setShowHistoryModal] = useState(false);
	const [currentQuiz, setCurrentQuiz] = useState(null);
	const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
	const [userAnswers, setUserAnswers] = useState([]);
	const [timeLeft, setTimeLeft] = useState(0);
	const [quizResults, setQuizResults] = useState(null);
	const [quizStartTime, setQuizStartTime] = useState(null);
	const [generateOptions, setGenerateOptions] = useState({
		source: "note",
		sourceId: "",
		quizType: "multiple_choice",
		numberOfQuestions: 0,
		timeLimit: 15,
		customPrompt: "",
		title: "",
	});
	const [generateLoading, setGenerateLoading] = useState(false);
	const [startQuizLoading, setStartQuizLoading] = useState(null); // quizId or null
	const [deleteQuizLoading, setDeleteQuizLoading] = useState(null); // quizId or null

	const navigate = useNavigate();

	useEffect(() => {
		fetchData();
	}, []);

	useEffect(() => {
		let timer;
		if (showQuizModal && timeLeft > 0) {
			timer = setInterval(() => {
				setTimeLeft((prev) => {
					if (prev <= 1) {
						handleSubmitQuiz();
						return 0;
					}
					return prev - 1;
				});
			}, 1000);
		}
		return () => clearInterval(timer);
	}, [showQuizModal, timeLeft]);

	const fetchData = async () => {
		try {
			const [quizzesRes, notesRes, decksRes, historyRes] = await Promise.all([
				axios.get("/content/quizzes", {
					headers: {
						Authorization: `Bearer ${localStorage.getItem("token")}`,
					},
				}),
				axios.get("/content/notes", {
					headers: {
						Authorization: `Bearer ${localStorage.getItem("token")}`,
					},
				}),
				axios.get("/content/flashcards/decks", {
					headers: {
						Authorization: `Bearer ${localStorage.getItem("token")}`,
					},
				}),
				axios
					.get("/content/quizzes/sessions/history", {
						headers: {
							Authorization: `Bearer ${localStorage.getItem("token")}`,
						},
					})
					.catch(() => ({ data: [] })), // Handle if endpoint doesn't exist
			]);

			setQuizzes(quizzesRes.data);
			setNotes(notesRes.data.notes || []);
			setDecks(decksRes.data);
			setQuizHistory(historyRes.data || []);
		} catch (error) {
			toast.error("Failed to fetch data");
		} finally {
			setLoading(false);
		}
	};

	const generateQuiz = async () => {
		try {
			if (
				generateOptions.source === "custom" &&
				(!generateOptions.customPrompt.trim() || !generateOptions.title?.trim())
			) {
				toast.error("Please enter your custom quiz requirement and title");
				return;
			}
			if (
				(generateOptions.source === "note" ||
					generateOptions.source === "deck") &&
				!generateOptions.sourceId
			) {
				toast.error("Please select a source");
				return;
			}
			setGenerateLoading(true);
			const optionsToSend = { ...generateOptions };

			delete optionsToSend.language;

			if (
				generateOptions.source === "note" ||
				generateOptions.source === "deck"
			) {

				if (generateOptions.numberOfQuestions === 0) {
					optionsToSend.numberOfQuestions = 0;
					delete optionsToSend.timeLimit;
				} else {

					if (!generateOptions.timeLimit) {
						toast.error(
							"Time limit is required when number of questions is specified"
						);
						setGenerateLoading(false);
						return;
					}
				}
			} else if (generateOptions.source === "custom") {

				if (!generateOptions.numberOfQuestions || !generateOptions.timeLimit) {
					toast.error(
						"Number of questions and time limit are required for custom quizzes"
					);
					setGenerateLoading(false);
					return;
				}
			}

			const response = await axios.post(
				"/content/quizzes/generate",
				optionsToSend,
				{
					headers: {
						Authorization: `Bearer ${localStorage.getItem("token")}`,
					},
				}
			);

			toast.success("Quiz generated successfully!");
			fetchData();
			setShowGenerateModal(false);
			setGenerateOptions({
				source: "note",
				sourceId: "",
				quizType: "multiple_choice",
				numberOfQuestions: 10,
				timeLimit: 15,
				customPrompt: "",
				title: "",
			});
		} catch (error) {
			toast.error("Failed to generate quiz");
		} finally {
			setGenerateLoading(false);
		}
	};

	const startQuiz = async (quiz) => {
		try {
			setStartQuizLoading(quiz._id);


			navigate(`/quiz/${quiz._id}/take`, {
				state: { sessionId: quiz.activeSessionId || null },
			});
		} catch (error) {
			toast.error("Failed to start quiz");
		} finally {
			setStartQuizLoading(null);
		}
	};

	const deleteQuiz = async (quizId) => {
		if (window.confirm("Are you sure you want to delete this quiz?")) {
			try {
				setDeleteQuizLoading(quizId);
				await axios.delete(`/content/quizzes/${quizId}`, {
					headers: {
						Authorization: `Bearer ${localStorage.getItem("token")}`,
					},
				});

				toast.success("Quiz deleted successfully!");
				fetchData();
			} catch (error) {
				toast.error("Failed to delete quiz");
			} finally {
				setDeleteQuizLoading(null);
			}
		}
	};

	const QuizCard = ({ quiz }) => (
		<Card className="h-100 border-0 shadow-sm hover-lift">
			<Card.Body>
				<div className="d-flex justify-content-between align-items-start mb-3">
					<h5 className="fw-bold mb-0">{quiz.title}</h5>
					<Badge bg="secondary">{quiz?.totalQuestions || 0} questions</Badge>
				</div>

				<div className="d-flex align-items-center mb-2">
					<Clock size={16} className="text-muted me-2" />
					<small className="text-muted">{quiz.timeLimit} minutes</small>
				</div>

				<div className="d-flex align-items-center mb-3">
					<Target size={16} className="text-muted me-2" />
					<small className="text-muted capitalize">
						{quiz.quizType.replace("_", " ")}
					</small>
				</div>

				<div className="d-flex justify-content-between align-items-center">
					<small className="text-muted d-flex align-items-center">
						<Calendar size={12} className="me-1" />
						<span>{new Date(quiz.createdAt).toLocaleDateString()}</span>
					</small>
					<div className="btn-group">
						<Button
							variant="primary"
							size="sm"
							onClick={() => startQuiz(quiz)}
							disabled={startQuizLoading === quiz._id}
						>
							<div className="d-flex justify-content-between align-items-center">
								<div className="d-flex justify-content-between align-items-center">
									<Play size={12} className="me-1" />
									<span>
										{quiz.activeSessionId === null &&
											quiz.status === "completed"
											? "Retake"
											: quiz.status === "inprogress" &&
												quiz.activeSessionId !== null
												? "Resume"
												: "Start"}
									</span>
								</div>
							</div>
						</Button>
						{quiz.isCompleted && (
							<Button
								variant="outline-info"
								size="sm"
								onClick={() => navigate(`/quiz/${quiz._id}/results`)}
							>
								<div className="d-flex align-items-center">
									<Eye size={12} className="me-1" />
									<span>Results</span>
								</div>
							</Button>
						)}
						<Button
							variant="outline-danger"
							size="sm"
							onClick={() => deleteQuiz(quiz._id)}
							disabled={deleteQuizLoading === quiz._id}
						>
							{deleteQuizLoading === quiz._id ? (
								<Spinner size="sm" animation="border" className="me-1" />
							) : (
								<Trash2 size={12} />
							)}
						</Button>
					</div>
				</div>
			</Card.Body>
		</Card>
	);

	if (loading) {
		return (
			<div className="d-flex justify-content-center align-items-center min-vh-100">
				<div className="spinner-border text-primary" role="status">
					<span className="visually-hidden">Loading...</span>
				</div>
			</div>
		);
	}

	const currentQuestion = currentQuiz?.quiz?.questions?.[currentQuestionIndex];


	const totalQuizzes = new Set(
		quizHistory.map((session) => session.quizId._id.toString())
	).size;


	const completedQuizzesList = quizHistory.filter(
		(session) => session.completedAt
	);


	const completedQuizzes = completedQuizzesList.length;


	const averageScore =
		completedQuizzes > 0
			? Math.round(
				completedQuizzesList.reduce(
					(acc, session) => acc + session.score,
					0
				) / completedQuizzes
			)
			: 0;


	const bestScore =
		completedQuizzes > 0
			? Math.max(...completedQuizzesList.map((session) => session.score))
			: 0;

	return (
		<Container fluid className="py-4">
			<Row className="mb-4">
				<Col md={8}>
					<h1 className="fw-bold mb-1">Quiz Center</h1>
					<p className="text-muted mb-0">
						Test your knowledge with AI-generated quizzes
					</p>
				</Col>
				<Col md={4} className="text-md-end">
					<Button
						variant="outline-primary"
						className="me-2"
						onClick={() => setShowHistoryModal(true)}
					>
						<div className="d-flex justify-content-between align-items-center">
							<Eye size={16} className="me-2" />
							<span>History</span>
						</div>
					</Button>
					<Button variant="primary" onClick={() => setShowGenerateModal(true)}>
						<div className="d-flex justify-content-between align-items-center">
							<Play size={16} className="me-2" />
							<span>Generate Quiz</span>
						</div>
					</Button>
				</Col>
			</Row>

			<Row className="g-4 mb-5">
				<Col md={3}>
					<Card className="text-center border-0 shadow-sm">
						<Card.Body>
							<div className="rounded-circle bg-primary bg-opacity-10 p-3 mx-auto mb-3 d-inline-flex">
								<BarChart3 className="text-primary" size={24} />
							</div>
							<h3 className="fw-bold">{totalQuizzes}</h3>
							<p className="text-muted mb-0">Total Quizzes</p>
						</Card.Body>
					</Card>
				</Col>
				<Col md={3}>
					<Card className="text-center border-0 shadow-sm">
						<Card.Body>
							<div className="rounded-circle bg-success bg-opacity-10 p-3 mx-auto mb-3 d-inline-flex">
								<CheckCircle className="text-success" size={24} />
							</div>
							<h3 className="fw-bold">{completedQuizzes}</h3>
							<p className="text-muted mb-0">Completed</p>
						</Card.Body>
					</Card>
				</Col>
				<Col md={3}>
					<Card className="text-center border-0 shadow-sm">
						<Card.Body>
							<div className="rounded-circle bg-warning bg-opacity-10 p-3 mx-auto mb-3 d-inline-flex">
								<Award className="text-warning" size={24} />
							</div>
							<h3 className="fw-bold">{averageScore}%</h3>
							<p className="text-muted mb-0">Average Score</p>
						</Card.Body>
					</Card>
				</Col>
				<Col md={3}>
					<Card className="text-center border-0 shadow-sm">
						<Card.Body>
							<div className="rounded-circle bg-info bg-opacity-10 p-3 mx-auto mb-3 d-inline-flex">
								<Target className="text-info" size={24} />
							</div>
							<h3 className="fw-bold">{bestScore}%</h3>
							<p className="text-muted mb-0">Best Score</p>
						</Card.Body>
					</Card>
				</Col>
			</Row>

			<Row className="mb-4">
				<Col>
					<h3 className="fw-bold mb-3">Available Quizzes</h3>
				</Col>
			</Row>

			{quizzes.length > 0 ? (
				<Row className="g-4">
					{quizzes.map((quiz) => (
						<Col key={quiz._id} md={6} lg={4}>
							<QuizCard quiz={quiz} />
						</Col>
					))}
				</Row>
			) : (
				<div className="text-center py-5">
					<div className="d-flex flex-column align-items-center">
						<BarChart3 size={64} className="text-muted mb-3" />
						<h4 className="text-muted mb-2">No quizzes available</h4>
						<p className="text-muted mb-4">
							Generate your first quiz from your notes or flashcard decks.
						</p>
						<Button
							variant="primary"
							onClick={() => setShowGenerateModal(true)}
						>
							<div className="d-flex justify-content-between align-items-center">
								<Play size={16} className="me-2" />
								<span>Generate Your First Quiz</span>
							</div>
						</Button>
					</div>
				</div>
			)}

			{/* Generate Quiz Modal */}
			<Modal
				show={showGenerateModal}
				onHide={generateLoading ? undefined : () => setShowGenerateModal(false)}
				backdrop={generateLoading ? "static" : true}
			>
				<Modal.Header closeButton={!generateLoading}>
					<Modal.Title>Generate New Quiz</Modal.Title>
				</Modal.Header>
				<Modal.Body>
					<Form>
						<Form.Group className="mb-3">
							<Form.Label>Source Type</Form.Label>
							<Form.Select
								value={generateOptions.source}
								onChange={(e) =>
									setGenerateOptions({
										...generateOptions,
										source: e.target.value,
										sourceId: "",
										customPrompt: "",
										title: "",
									})
								}
							>
								<option value="note">From Note</option>
								<option value="deck">From Flashcard Deck</option>
								<option value="custom">Custom</option>
							</Form.Select>
						</Form.Group>
						{generateOptions.source === "custom" ? (
							<>
								<Form.Group className="mb-3">
									<Form.Label>Quiz Title</Form.Label>
									<Form.Control
										type="text"
										value={generateOptions.title || ""}
										onChange={(e) =>
											setGenerateOptions({
												...generateOptions,
												title: e.target.value,
											})
										}
										placeholder="Enter quiz title (e.g., 'World War II Quiz')"
										required
									/>
								</Form.Group>
								<Form.Group className="mb-3">
									<Form.Label>Custom Quiz Requirement</Form.Label>
									<Form.Control
										as="textarea"
										rows={4}
										value={generateOptions.customPrompt}
										onChange={(e) =>
											setGenerateOptions({
												...generateOptions,
												customPrompt: e.target.value,
											})
										}
										placeholder="Describe your quiz requirement (e.g., 'Create a quiz about World War II')"
										required
									/>
								</Form.Group>
							</>
						) : (
							<Form.Group className="mb-3">
								<Form.Label>
									Select {generateOptions.source === "note" ? "Note" : "Deck"}
								</Form.Label>
								<Form.Select
									value={generateOptions.sourceId}
									onChange={(e) =>
										setGenerateOptions({
											...generateOptions,
											sourceId: e.target.value,
										})
									}
									required
								>
									<option value="">Choose a {generateOptions.source}...</option>
									{(generateOptions.source === "note" ? notes : decks).map(
										(item) => (
											<option key={item._id} value={item._id}>
												{item.title || item.name}
											</option>
										)
									)}
								</Form.Select>
							</Form.Group>
						)}
						<Form.Group className="mb-3">
							<Form.Label>Quiz Type</Form.Label>
							<Form.Select
								value={generateOptions.quizType}
								onChange={(e) =>
									setGenerateOptions({
										...generateOptions,
										quizType: e.target.value,
									})
								}
							>
								<option value="multiple_choice">Multiple Choice</option>
								<option value="true_false">True/False</option>
								<option value="fill_blank">Fill in the Blank</option>
								<option value="mixed">Mixed</option>
							</Form.Select>
						</Form.Group>

						{(generateOptions.source === "note" ||
							generateOptions.source === "deck") && (
								<Form.Group className="mb-3">
									<Form.Label>Number of Questions (Optional)</Form.Label>
									<Form.Control
										type="number"
										min="0"
										max="200"
										value={generateOptions.numberOfQuestions}
										onChange={(e) =>
											setGenerateOptions({
												...generateOptions,
												numberOfQuestions: parseInt(e.target.value),
											})
										}
										placeholder="Enter number of questions (0 for auto-generate)"
									/>
									<Form.Text className="text-muted">
										Enter 0 to auto-generate based on content, or specify a number
										between 1-200
									</Form.Text>
								</Form.Group>
							)}

						{generateOptions.source === "custom" && (
							<Form.Group className="mb-3">
								<Form.Label>Number of Questions</Form.Label>
								<Form.Control
									type="number"
									min="1"
									max="200"
									value={generateOptions.numberOfQuestions}
									onChange={(e) =>
										setGenerateOptions({
											...generateOptions,
											numberOfQuestions: parseInt(e.target.value),
										})
									}
									placeholder="Enter number of questions"
									required
								/>
							</Form.Group>
						)}

						{((generateOptions.source === "note" ||
							generateOptions.source === "deck") &&
							generateOptions.numberOfQuestions > 0) ||
							generateOptions.source === "custom" ? (
							<Form.Group className="mb-3">
								<Form.Label>Time Limit (minutes)</Form.Label>
								<Form.Control
									type="number"
									min="1"
									max="480"
									value={generateOptions.timeLimit}
									onChange={(e) =>
										setGenerateOptions({
											...generateOptions,
											timeLimit: parseInt(e.target.value),
										})
									}
									placeholder="Enter time limit in minutes"
									required
								/>
							</Form.Group>
						) : null}
					</Form>
				</Modal.Body>
				<Modal.Footer>
					<Button
						variant="secondary"
						onClick={() => setShowGenerateModal(false)}
						disabled={generateLoading}
					>
						Cancel
					</Button>
					<Button
						variant="primary"
						onClick={generateQuiz}
						disabled={
							generateLoading ||
							(generateOptions.source === "custom"
								? !generateOptions.customPrompt.trim() ||
								!generateOptions.title?.trim()
								: !generateOptions.sourceId)
						}
					>
						<div className="d-flex align-items-center">
							{generateLoading ? (
								<Spinner size="sm" animation="border" className="me-2" />
							) : (
								<Play size={16} className="me-2" />
							)}
							<span>Generate Quiz</span>
						</div>
					</Button>
				</Modal.Footer>
			</Modal>

			{/* Quiz History Modal */}
			<Modal
				show={showHistoryModal}
				onHide={() => setShowHistoryModal(false)}
				size="lg"
			>
				<Modal.Header closeButton>
					<Modal.Title>Quiz History</Modal.Title>
				</Modal.Header>
				<Modal.Body>
					{quizHistory.length > 0 ? (
						<div className="list-group">
							{quizHistory.map((session, index) => (
								<div
									key={session._id || index}
									className="list-group-item border-0 shadow-sm mb-3 rounded"
								>
									<div className="d-flex justify-content-between align-items-start">
										<div>
											<h6 className="fw-bold mb-1">
												{session.quizId?.title || "Quiz"}
											</h6>
											<p className="text-muted mb-2">
												Score: {session.score}% ({session.correctAnswers}/
												{session.totalQuestions})
											</p>
											<small className="text-muted d-flex align-items-center">
												<Calendar size={12} className="me-1" />
												<span>
													{new Date(session.completedAt).toLocaleDateString()}
												</span>
											</small>
										</div>
										<div className="d-flex flex-column align-items-end">
											<Badge
												bg={
													session.score >= 80
														? "success"
														: session.score >= 60
															? "warning"
															: "danger"
												}
												className="mb-2"
											>
												{session.score}%
											</Badge>
											<Button
												size="sm"
												variant="outline-primary"
												onClick={() =>
													navigate(
														`/quiz/${session.quizId?._id}/results/${session._id}`,
														{
															state: { sessionId: session._id },
														}
													)
												}
											>
												View Result
											</Button>
										</div>
									</div>
								</div>
							))}
						</div>
					) : (
						<div className="text-center py-4 d-flex flex-column align-items-center">
							<BarChart3 size={48} className="text-muted mb-3" />
							<h5 className="text-muted mb-2">No quiz history</h5>
							<p className="text-muted">
								Complete some quizzes to see your history here.
							</p>
						</div>
					)}
				</Modal.Body>
				<Modal.Footer>
					<Button
						variant="secondary"
						onClick={() => setShowHistoryModal(false)}
					>
						Close
					</Button>
				</Modal.Footer>
			</Modal>
		</Container>
	);
};

export default Quiz;
